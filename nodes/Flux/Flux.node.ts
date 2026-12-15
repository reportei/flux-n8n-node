import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError, sleep } from 'n8n-workflow';

import {
	fluxApiRequest,
	getAccounts,
	getProjects,
	getReviewGroups,
	pathId,
	simplifyPost,
	splitIds,
	splitList,
} from './GenericFunctions';

const MEDIA_POLL_INTERVAL_MS = 5000;

export class Flux implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Flux',
		name: 'flux',
		icon: { light: 'file:flux.svg', dark: 'file:flux.dark.svg' },
		usableAsTool: true,
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Create, schedule, review and publish social media posts in Flux',
		defaults: { name: 'Flux' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'fluxApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Post', value: 'post' },
					{ name: 'Media', value: 'media' },
				],
				default: 'post',
			},

			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['post'] } },
				options: [
					{ name: 'Create', value: 'create', action: 'Create a post' },
					{ name: 'Get', value: 'get', action: 'Get a post' },
					{ name: 'Publish Now', value: 'publish', action: 'Publish posts now' },
					{ name: 'Review', value: 'review', action: 'Approve or request changes on a post' },
					{ name: 'Update', value: 'update', action: 'Update a post' },
				],
				default: 'create',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['media'] } },
				options: [
					{ name: 'Get', value: 'get', action: 'Get a media' },
					{ name: 'Upload', value: 'upload', action: 'Upload a media' },
				],
				default: 'upload',
			},

			{
				displayName: 'Project Name or ID',
				name: 'projectId',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getProjects' },
				required: true,
				default: '',
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
				displayOptions: {
					show: { resource: ['post'], operation: ['create'] },
				},
			},
			{
				displayName: 'Project Name or ID',
				name: 'projectId',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getProjects' },
				required: true,
				default: '',
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
				displayOptions: {
					show: { resource: ['media'], operation: ['upload'] },
				},
			},

			{
				displayName: 'Accounts and Formats',
				name: 'accounts',
				type: 'multiOptions',
				typeOptions: { loadOptionsMethod: 'getAccounts', loadOptionsDependsOn: ['projectId'] },
				required: true,
				default: [],
				description:
					'Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
				displayOptions: { show: { resource: ['post'], operation: ['create'] } },
			},
			{
				displayName: 'Action',
				name: 'intent',
				type: 'options',
				options: [
					{ name: 'Save as Draft', value: 'draft' },
					{ name: 'Schedule', value: 'schedule' },
					{ name: 'Publish Now', value: 'publish_now' },
					{ name: 'Send to Review', value: 'send_to_review' },
				],
				required: true,
				default: 'draft',
				displayOptions: { show: { resource: ['post'], operation: ['create'] } },
			},
			{
				displayName: 'Publish At',
				name: 'scheduleAt',
				type: 'dateTime',
				required: true,
				default: '',
				displayOptions: {
					show: { resource: ['post'], operation: ['create'], intent: ['schedule'] },
				},
			},
			{
				displayName: 'Additional Fields',
				name: 'additionalFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: { show: { resource: ['post'], operation: ['create'] } },
				options: [
					{
						displayName: 'Caption',
						name: 'caption',
						type: 'string',
						typeOptions: { rows: 4 },
						default: '',
					},
					{
						displayName: 'Individual Approval',
						name: 'individualApproval',
						type: 'boolean',
						default: false,
						description: 'Whether this post is reviewed on its own instead of by a review group',
					},
					{
						displayName: 'Internal Title',
						name: 'title',
						type: 'string',
						default: '',
					},
					{
						displayName: 'Media IDs',
						name: 'mediaIds',
						type: 'string',
						default: '',
						description: 'IDs returned by Media → Upload, separated by commas',
					},
					{
						displayName: 'Media URLs',
						name: 'mediaUrls',
						type: 'string',
						default: '',
						description:
							'Public HTTPS links to images or videos, separated by commas, in carousel order. Flux downloads them before creating the post.',
					},
					{
						displayName: 'Media Wait (Seconds)',
						name: 'mediaWaitSeconds',
						type: 'number',
						typeOptions: { minValue: 0 },
						default: 120,
						description: 'How long to wait for Flux to finish downloading large media',
					},
					{
						displayName: 'Planned Publish Date',
						name: 'reviewScheduleAt',
						type: 'dateTime',
						default: '',
						description: 'Date to publish after approval. Only used with the Send to Review action.',
					},
					{
						displayName: 'Publish Only If Approved',
						name: 'publishOnlyIfApproved',
						type: 'boolean',
						default: false,
						description: 'Whether a post sent to review is published only after approval',
					},
					{
						displayName: 'Review Group Name or ID',
						name: 'reviewGroupId',
						type: 'options',
						typeOptions: { loadOptionsMethod: 'getReviewGroups', loadOptionsDependsOn: ['projectId'] },
						default: '',
						description:
							'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
					},
				],
			},

			{
				displayName: 'Post ID',
				name: 'postId',
				type: 'number',
				required: true,
				default: 0,
				displayOptions: { show: { resource: ['post'], operation: ['get', 'update', 'review'] } },
			},
			{
				displayName: 'Simplify',
				name: 'simplify',
				type: 'boolean',
				default: true,
				description: 'Whether to return a simplified version of the response instead of the raw data',
				displayOptions: { show: { resource: ['post'], operation: ['get', 'update'] } },
			},
			{
				displayName: 'Update Fields',
				name: 'updateFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: { show: { resource: ['post'], operation: ['update'] } },
				options: [
					{
						displayName: 'Caption',
						name: 'caption',
						type: 'string',
						typeOptions: { rows: 4 },
						default: '',
					},
					{
						displayName: 'Publish At',
						name: 'scheduleAt',
						type: 'dateTime',
						default: '',
					},
				],
			},

			{
				displayName: 'Decision',
				name: 'decision',
				type: 'options',
				options: [
					{ name: 'Approve', value: 'approved' },
					{ name: 'Request Changes', value: 'request_changes' },
				],
				required: true,
				default: 'approved',
				displayOptions: { show: { resource: ['post'], operation: ['review'] } },
			},
			{
				displayName: 'Additional Fields',
				name: 'reviewFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: { show: { resource: ['post'], operation: ['review'] } },
				options: [
					{
						displayName: 'Comment',
						name: 'comments',
						type: 'string',
						typeOptions: { rows: 3 },
						default: '',
						description: 'Required to request changes',
					},
				],
			},

			{
				displayName: 'Post Group ID',
				name: 'assetGroupId',
				type: 'number',
				required: true,
				default: 0,
				description: 'The asset_group_id returned by Create and by the trigger',
				displayOptions: { show: { resource: ['post'], operation: ['publish'] } },
			},
			{
				displayName: 'Additional Fields',
				name: 'publishFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: { show: { resource: ['post'], operation: ['publish'] } },
				options: [
					{
						displayName: 'Post IDs',
						name: 'postIds',
						type: 'string',
						default: '',
						description: 'Separated by commas. Leave empty to publish every post of the group.',
					},
				],
			},

			{
				displayName: 'Media URL',
				name: 'sourceUrl',
				type: 'string',
				required: true,
				default: '',
				description: 'Public HTTPS link to an image or video',
				displayOptions: { show: { resource: ['media'], operation: ['upload'] } },
			},
			{
				displayName: 'Media ID',
				name: 'mediaId',
				type: 'number',
				required: true,
				default: 0,
				displayOptions: { show: { resource: ['media'], operation: ['get'] } },
			},
		],
	};

	methods = {
		loadOptions: { getProjects, getAccounts, getReviewGroups },
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				let response: IDataObject;

				if (resource === 'media') {
					response =
						operation === 'upload'
							? await fluxApiRequest.call(this, 'POST', '/media', {
									project_id: this.getNodeParameter('projectId', i) as number,
									source_url: this.getNodeParameter('sourceUrl', i) as string,
								})
							: await fluxApiRequest.call(this, 'GET', `/media/${pathId.call(this, this.getNodeParameter('mediaId', i), 'Media ID')}`);
				} else if (operation === 'create') {
					response = await createPost.call(this, i);
				} else if (operation === 'get') {
					response = await fluxApiRequest.call(
						this,
						'GET',
						`/posts/${pathId.call(this, this.getNodeParameter('postId', i), 'Post ID')}`,
					);
				} else if (operation === 'update') {
					const fields = this.getNodeParameter('updateFields', i) as IDataObject;
					const body: IDataObject = {};
					if (fields.caption) body.caption = fields.caption;
					if (fields.scheduleAt) body.schedule_at = fields.scheduleAt;

					response = await fluxApiRequest.call(
						this,
						'PATCH',
						`/posts/${pathId.call(this, this.getNodeParameter('postId', i), 'Post ID')}`,
						body,
					);
				} else if (operation === 'review') {
					const comments = (this.getNodeParameter('reviewFields', i, {}) as IDataObject).comments as string | undefined;
					response = await fluxApiRequest.call(this, 'POST', `/posts/${pathId.call(this, this.getNodeParameter('postId', i), 'Post ID')}/reviews`, {
						status: this.getNodeParameter('decision', i) as string,
						comments: comments || null,
					});
				} else {
					response = await publishGroup.call(this, i);
				}

				let json = (response.data as IDataObject) ?? response;
				if (resource === 'post' && ['get', 'update'].includes(operation) && this.getNodeParameter('simplify', i, true)) {
					json = simplifyPost(json);
				}

				returnData.push({ json, pairedItem: { item: i } });
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
					continue;
				}
				throw new NodeApiError(this.getNode(), error as JsonObject, {
					itemIndex: i,
					message: (error as Error).message,
				});
			}
		}

		return [returnData];
	}
}

async function createPost(this: IExecuteFunctions, i: number): Promise<IDataObject> {
	const projectId = Number(this.getNodeParameter('projectId', i));
	const additional = this.getNodeParameter('additionalFields', i) as IDataObject;
	const waitSeconds = additional.mediaWaitSeconds === undefined ? 120 : Number(additional.mediaWaitSeconds);

	const mediaIds: number[] = [];
	for (const url of splitList(additional.mediaUrls)) {
		const media = await fluxApiRequest.call(this, 'POST', '/media', { project_id: projectId, source_url: url });
		mediaIds.push(Number((media.data as IDataObject).id));
	}

	// Same rule as the API and the MCP: media still being downloaded cannot go into a post.
	const deadline = Date.now() + waitSeconds * 1000;
	for (const id of mediaIds) {
		let status = 'processing';
		while (status === 'processing') {
			status = String(((await fluxApiRequest.call(this, 'GET', `/media/${id}`)).data as IDataObject).status);
			if (status !== 'processing') break;
			if (Date.now() >= deadline) {
				throw new NodeOperationError(
					this.getNode(),
					`Media ${id} is still being downloaded by Flux. Raise "Media Wait (Seconds)" or upload it first with Media → Upload.`,
					{ itemIndex: i },
				);
			}
			await sleep(MEDIA_POLL_INTERVAL_MS);
		}
		if (status !== 'ready') {
			throw new NodeOperationError(this.getNode(), `Flux could not download media ${id}. Check that the link is public.`, {
				itemIndex: i,
			});
		}
	}
	mediaIds.push(...splitIds(additional.mediaIds));

	const rawAccounts = this.getNodeParameter('accounts', i) as string[] | string;
	const accounts = Array.isArray(rawAccounts) ? rawAccounts : splitList(rawAccounts);
	const posts = accounts.map((value) => {
		const [integrationId, type] = String(value).split(':');
		if (!Number(integrationId) || !type) {
			throw new NodeOperationError(this.getNode(), `Invalid account "${value}". Use "integrationId:format".`, {
				itemIndex: i,
			});
		}
		return { integration_id: Number(integrationId), type };
	});

	const intent = this.getNodeParameter('intent', i) as string;
	const body: IDataObject = {
		project_id: projectId,
		intent,
		caption: (additional.caption as string) || null,
		media_ids: mediaIds,
		posts,
	};

	const scheduleAt =
		intent === 'schedule' ? (this.getNodeParameter('scheduleAt', i) as string) : (additional.reviewScheduleAt as string);
	if (['schedule', 'send_to_review'].includes(intent) && scheduleAt) body.schedule_at = scheduleAt;
	if (additional.title) body.title = additional.title;
	if (additional.reviewGroupId) body.review_group_id = Number(additional.reviewGroupId);
	if (additional.individualApproval !== undefined) body.individual_approval = additional.individualApproval;
	if (additional.publishOnlyIfApproved !== undefined) body.publish_only_if_approved = additional.publishOnlyIfApproved;

	return fluxApiRequest.call(this, 'POST', '/posts', body);
}

async function publishGroup(this: IExecuteFunctions, i: number): Promise<IDataObject> {
	const groupId = pathId.call(this, this.getNodeParameter('assetGroupId', i), 'Post Group ID');
	let postIds = splitIds((this.getNodeParameter('publishFields', i, {}) as IDataObject).postIds);

	if (postIds.length === 0) {
		const group = await fluxApiRequest.call(this, 'GET', `/posts/group/${groupId}`);
		postIds = (((group.data as IDataObject).posts as IDataObject[]) ?? []).map((post) => Number(post.id));
	}

	return fluxApiRequest.call(this, 'POST', `/posts/group/${groupId}/publish`, { post_ids: postIds });
}
