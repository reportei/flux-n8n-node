import type {
	IDataObject,
	IHookFunctions,
	ILoadOptionsFunctions,
	INodePropertyOptions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';

import { fluxApiRequest, getProjects, isNotFound, verifyFluxSignature } from '../Flux/GenericFunctions';

export class FluxTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Flux Trigger',
		name: 'fluxTrigger',
		icon: { light: 'file:flux.svg', dark: 'file:flux.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["event"]}}',
		description: 'Starts the workflow when something happens to a post or an account in Flux',
		defaults: { name: 'Flux Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'fluxApi', required: true }],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'webhook',
			},
		],
		properties: [
			{
				displayName: 'Event',
				name: 'event',
				type: 'options',
				required: true,
				default: 'post.published',
				options: [
					{ name: 'Account Disconnected', value: 'integration.disconnected' },
					{ name: 'Account Reconnected', value: 'integration.reconnected' },
					{ name: 'Post Created', value: 'post.created' },
					{ name: 'Post Deleted', value: 'post.deleted' },
					{ name: 'Post Failed', value: 'post.failed' },
					{ name: 'Post Not Published', value: 'post.not_published' },
					{ name: 'Post Published', value: 'post.published' },
					{ name: 'Post Review Decided', value: 'post.review_decided' },
					{ name: 'Post Scheduled', value: 'post.scheduled' },
					{ name: 'Post Updated', value: 'post.updated' },
				],
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				options: [
					{
						displayName: 'Project Name or ID',
						name: 'projectId',
						type: 'options',
						typeOptions: { loadOptionsMethod: 'getTriggerProjects' },
						default: '',
						description:
							'Leave empty to receive events from every project the API key reaches. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
					},
				],
			},
		],
	};

	methods = {
		loadOptions: {
			async getTriggerProjects(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return [{ name: 'All Projects', value: '' }, ...(await getProjects.call(this))];
			},
		},
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				return Boolean(this.getWorkflowStaticData('node').webhookId);
			},

			async create(this: IHookFunctions): Promise<boolean> {
				const projectId = (this.getNodeParameter('options', {}) as IDataObject).projectId as string | number | undefined;

				const response = await fluxApiRequest.call(this, 'POST', '/webhooks', {
					url: this.getNodeWebhookUrl('default') as string,
					events: [this.getNodeParameter('event') as string],
					source: 'n8n',
					projects: projectId || 'all',
					description: `n8n: ${this.getWorkflow().name ?? this.getWorkflow().id ?? ''}`.slice(0, 255),
				});

				const subscription = response.data as IDataObject;
				const staticData = this.getWorkflowStaticData('node');
				staticData.webhookId = subscription.id;
				staticData.webhookSecret = subscription.secret;

				return true;
			},

			async delete(this: IHookFunctions): Promise<boolean> {
				const staticData = this.getWorkflowStaticData('node');

				if (staticData.webhookId) {
					try {
						await fluxApiRequest.call(this, 'DELETE', `/webhooks/${encodeURIComponent(String(staticData.webhookId))}`);
					} catch (error) {
						// Already gone on the Flux side, e.g. removed after the URL stopped answering.
						if (!isNotFound(error)) return false;
					}
				}

				delete staticData.webhookId;
				delete staticData.webhookSecret;

				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const secret = this.getWorkflowStaticData('node').webhookSecret as string | undefined;
		const rawBody = (this.getRequestObject() as unknown as { rawBody?: Buffer }).rawBody;
		const header = this.getHeaderData()['flux-signature'] as string | undefined;

		if (!secret || !rawBody || !header || !verifyFluxSignature(rawBody.toString('utf8'), header, secret)) {
			this.getResponseObject().status(401).send('Invalid Flux-Signature');
			return { noWebhookResponse: true };
		}

		return { workflowData: [this.helpers.returnJsonArray(this.getBodyData())] };
	}
}
