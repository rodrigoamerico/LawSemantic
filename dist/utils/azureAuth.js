"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getGraphClient = getGraphClient;
exports.refreshTokenIfNeeded = refreshTokenIfNeeded;
const identity_1 = require("@azure/identity");
const microsoft_graph_client_1 = require("@microsoft/microsoft-graph-client");
const azureTokenCredentials_1 = require("@microsoft/microsoft-graph-client/authProviders/azureTokenCredentials");
let graphClient = null;
let tokenExpiry = null;
async function getGraphClient() {
    // Verifica se o token ainda é válido (com margem de 5 minutos)
    if (graphClient && tokenExpiry && tokenExpiry > new Date(Date.now() + 5 * 60 * 1000)) {
        return graphClient;
    }
    const credential = new identity_1.ClientSecretCredential(process.env.AZURE_TENANT_ID, process.env.AZURE_CLIENT_ID, process.env.AZURE_CLIENT_SECRET);
    const authProvider = new azureTokenCredentials_1.TokenCredentialAuthenticationProvider(credential, {
        scopes: ['https://graph.microsoft.com/.default']
    });
    graphClient = microsoft_graph_client_1.Client.initWithMiddleware({
        authProvider,
    });
    // Define a expiração do token (1 hora a partir de agora)
    tokenExpiry = new Date(Date.now() + 60 * 60 * 1000);
    return graphClient;
}
async function refreshTokenIfNeeded() {
    await getGraphClient();
}
