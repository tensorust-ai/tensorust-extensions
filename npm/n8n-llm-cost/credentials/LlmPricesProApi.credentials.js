'use strict';
class LlmPricesProApi {
  constructor() {
    this.name = 'llmPricesProApi';
    this.displayName = 'LLM Prices Pro API';
    this.icon = 'file:../nodes/LlmCost/cost.svg';
    this.documentationUrl = 'https://prices.tensorust.com/checkout?plan=pro&channel=n8n-node';
    this.properties = [
      { displayName: 'API Key', name: 'apiKey', type: 'string', typeOptions: { password: true }, default: '', required: true, description: 'Comes with <a href="https://prices.tensorust.com/checkout?plan=pro&channel=n8n-node" target="_blank">LLM Prices Pro</a>, $39 a month' },
      { displayName: 'Base URL', name: 'baseUrl', type: 'string', default: 'https://prices.tensorust.com', description: 'Change only when routing through a proxy' },
    ];
    this.authenticate = { type: 'generic', properties: { headers: { Authorization: '=Bearer {{$credentials.apiKey}}' } } };
    this.test = { request: { baseURL: '={{$credentials.baseUrl}}', url: '/v1/me', method: 'GET' } };
  }
}
exports.LlmPricesProApi = LlmPricesProApi;
