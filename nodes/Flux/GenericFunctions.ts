import { createHmac, timingSafeEqual } from 'crypto';
import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	INodePropertyOptions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';

type FluxContext = IExecuteFunctions | IHookFunctions | ILoadOptionsFunctions;

const MAX_PAGES = 20;

const SIGNATURE_TOLERANCE_SECONDS = 300;

export async function fluxApiRequest(
	this: FluxContext,
	method: IHttpRequestMethods,
	path: string,
	body?: IDataObject,
	qs?: IDataObject,
): Promise<IDataObject> {
	const credentials = await this.getCredentials('fluxApi');
	const baseUrl = String(credentials.baseUrl).replace(/\/+$/, '');

	const options: IHttpRequestOptions = {
		method,
		url: `${baseUrl}/api/v1${path}`,
		json: true,
	};

	if (body !== undefined) options.body = body;
	if (qs !== undefined) options.qs = qs;

	try {
		return (await this.helpers.httpRequestWithAuthentication.call(this, 'fluxApi', options)) as IDataObject;
	} catch (error) {
		throw new NodeApiError(this.getNode(), error as JsonObject, fluxErrorDetails(error));
	}
}

export async function fluxApiRequestAllItems(
	this: FluxContext,
	path: string,
	qs: IDataObject = {},
): Promise<IDataObject[]> {
	const items: IDataObject[] = [];

	for (let page = 1; page <= MAX_PAGES; page++) {
		const response = await fluxApiRequest.call(this, 'GET', path, undefined, { ...qs, per_page: 50, page });
		items.push(...((response.data as IDataObject[]) ?? []));

		const meta = (response.meta as IDataObject | undefined) ?? {};
		if (!meta.last_page || page >= Number(meta.last_page)) break;
	}

	return items;
}

/**
 * Flux answers errors as {error: {type, message, details}}; without this n8n shows only the status.
 */
interface ErrorLike {
	httpCode?: string | number;
	response?: { status?: number; body?: { error?: FluxErrorBody }; data?: { error?: FluxErrorBody } };
	cause?: { response?: { data?: { error?: FluxErrorBody } } };
}

interface FluxErrorBody {
	message?: string;
	details?: Record<string, unknown>;
}

function fluxErrorDetails(rawError: unknown): { message?: string; description?: string; httpCode?: string } {
	const error = rawError as ErrorLike;
	const envelope = (error?.response?.body ?? error?.response?.data ?? error?.cause?.response?.data)?.error;

	if (!envelope?.message) return {};

	const details = Object.values((envelope.details ?? {}) as Record<string, unknown>)
		.flat()
		.map(String)
		.join(' ');

	return {
		message: envelope.message,
		description: details || undefined,
		httpCode: String(error?.response?.status ?? error?.httpCode ?? ''),
	};
}

export function isNotFound(rawError: unknown): boolean {
	const error = rawError as ErrorLike;
	return String(error?.httpCode ?? error?.response?.status ?? '') === '404';
}

/**
 * Ids reach the URL path, and an expression can put anything in a number field.
 */
export function pathId(this: FluxContext, value: unknown, label: string): number {
	const id = Number(value);

	if (!Number.isInteger(id) || id <= 0) {
		throw new NodeOperationError(this.getNode(), `${label} must be a positive whole number.`);
	}

	return id;
}

const SIMPLE_POST_FIELDS = [
	'id',
	'asset_group_id',
	'project',
	'network',
	'account',
	'type',
	'status',
	'review_status',
	'caption',
	'schedule_at',
	'published_url',
];

export function simplifyPost(post: IDataObject): IDataObject {
	return Object.fromEntries(Object.entries(post).filter(([key]) => SIMPLE_POST_FIELDS.includes(key)));
}

export function splitIds(value: unknown): number[] {
	return String(value ?? '')
		.split(/[\s,]+/)
		.map(Number)
		.filter((id) => Number.isInteger(id) && id > 0);
}

export function splitList(value: unknown): string[] {
	return String(value ?? '')
		.split(/[\s,]+/)
		.map((item) => item.trim())
		.filter(Boolean);
}

/**
 * Same check as Stripe-Signature: `t=<unix>,v1=<hex hmac of "t.body">`, possibly with two v1 while a
 * rotated secret is still valid.
 */
export function verifyFluxSignature(rawBody: string, header: string, secret: string): boolean {
	const parts = header.split(',').map((part) => part.trim());
	const timestamp = Number(parts.find((part) => part.startsWith('t='))?.slice(2));
	const signatures = parts.filter((part) => part.startsWith('v1=')).map((part) => part.slice(3));

	if (!timestamp || signatures.length === 0) return false;
	if (Math.abs(Date.now() / 1000 - timestamp) > SIGNATURE_TOLERANCE_SECONDS) return false;

	const expected = Buffer.from(createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex'));

	return signatures.some((signature) => {
		const received = Buffer.from(signature);
		return received.length === expected.length && timingSafeEqual(received, expected);
	});
}

export async function getProjects(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	const projects = await fluxApiRequestAllItems.call(this, '/projects');

	return projects.map((project) => ({ name: String(project.name), value: Number(project.id) }));
}

export async function getAccounts(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	const projectId = this.getCurrentNodeParameter('projectId');
	if (!projectId) return [];

	const integrations = await fluxApiRequestAllItems.call(this, '/integrations', {
		project_id: projectId,
		status: 'active',
	});

	// The format depends on the network, so each option pairs an account with one of its formats.
	return integrations.flatMap((integration) => {
		const account = (integration.account as IDataObject | undefined) ?? {};
		return ((integration.supported_types as string[]) ?? []).map((type) => ({
			name: `${integration.network} · ${account.name} · ${type}`,
			value: `${integration.id}:${type}`,
		}));
	});
}

export async function getReviewGroups(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	const projectId = this.getCurrentNodeParameter('projectId');
	if (!projectId) return [];

	const groups = await fluxApiRequestAllItems.call(this, '/review-groups', { project_id: projectId });

	return groups.map((group) => ({ name: String(group.name), value: Number(group.id) }));
}
