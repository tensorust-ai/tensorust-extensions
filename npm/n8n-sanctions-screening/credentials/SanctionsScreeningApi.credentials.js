'use strict';
class SanctionsScreeningApi {
  constructor() {
    this.name = 'sanctionsScreeningApi';
    this.displayName = 'Sanctions Screening API';
    this.icon = 'file:../nodes/SanctionsScreening/screening.svg';
    this.documentationUrl = 'https://tensorust.com/restricted-parties/checkout?src=n8n-node';
    this.properties = [
      { displayName: 'API Key', name: 'apiKey', type: 'string', typeOptions: { password: true }, default: '', required: true, description: 'Starts with urp_. Get one at <a href="https://tensorust.com/restricted-parties/checkout?src=n8n-node" target="_blank">tensorust.com/restricted-parties</a>.' },
      { displayName: 'Base URL', name: 'baseUrl', type: 'string', default: 'https://feed.tensorust.com', description: 'Change only when routing through a proxy' },
    ];
    this.authenticate = { type: 'generic', properties: { headers: { Authorization: '=Bearer {{$credentials.apiKey}}' } } };
    this.test = { request: { baseURL: '={{$credentials.baseUrl}}', url: '/v1/exposure', qs: { name: 'Hikvision' }, method: 'GET' } };
  }
}
exports.SanctionsScreeningApi = SanctionsScreeningApi;
