import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class FluxApi implements ICredentialType {
	name = 'fluxApi';

	displayName = 'Flux API';

	icon = { light: 'file:flux.svg', dark: 'file:flux.dark.svg' } as const;

	documentationUrl = 'https://github.com/reportei/flux-n8n-node#readme';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'Go to the <a href="https://flux.reportei.com/company/edit/api" target="_blank">API Tokens</a> page in your Flux account settings, create a token and paste it here',
		},
		{
			displayName: 'Base URL',
			name: 'baseUrl',
			type: 'string',
			default: 'https://flux.reportei.com',
			description: 'Change only to point at a test environment',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
				Accept: 'application/json',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl.replace(/\\/+$/, "")}}/api/v1',
			url: '/me',
		},
	};
}
