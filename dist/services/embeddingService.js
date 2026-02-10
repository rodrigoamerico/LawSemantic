"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getTokenStats = getTokenStats;
exports.resetTokenStats = resetTokenStats;
exports.createEmbeddingsBatch = createEmbeddingsBatch;
exports.createEmbedding = createEmbedding;
exports.cosineSimilarity = cosineSimilarity;
const openai_1 = __importDefault(require("openai"));
const dotenv = __importStar(require("dotenv"));
dotenv.config();
const openai = new openai_1.default({
    apiKey: process.env.OPENAI_API_KEY,
});
const EMBEDDING_MODEL = 'text-embedding-3-small';
// Tracking de tokens
let totalTokensUsed = 0;
let totalRequests = 0;
function getTokenStats() {
    return {
        totalTokens: totalTokensUsed,
        totalRequests: totalRequests,
        averageTokensPerRequest: totalRequests > 0 ? totalTokensUsed / totalRequests : 0
    };
}
function resetTokenStats() {
    totalTokensUsed = 0;
    totalRequests = 0;
}
function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}
async function createEmbeddingsBatch(texts) {
    const embeddings = [];
    const batchSize = 10;
    const maxRetries = 5;
    console.log(`🧠 Processando ${texts.length} textos em lotes de ${batchSize}...`);
    console.log(`📌 Usando modelo: ${EMBEDDING_MODEL}\n`);
    for (let i = 0; i < texts.length; i += batchSize) {
        const batch = texts.slice(i, i + batchSize);
        const batchNum = Math.floor(i / batchSize) + 1;
        const totalBatches = Math.ceil(texts.length / batchSize);
        const truncatedBatch = batch.map(text => text.substring(0, 6000));
        let retryCount = 0;
        let success = false;
        while (retryCount < maxRetries && !success) {
            try {
                console.log(`   Lote ${batchNum}/${totalBatches} (${batch.length} textos)...`);
                const response = await openai.embeddings.create({
                    model: EMBEDDING_MODEL,
                    input: truncatedBatch,
                });
                embeddings.push(...response.data.map(d => d.embedding));
                success = true;
                if (response.usage) {
                    totalTokensUsed += response.usage.total_tokens;
                    totalRequests++;
                    console.log(`   📊 Tokens usados neste lote: ${response.usage.total_tokens}`);
                }
                if (i + batchSize < texts.length) {
                    console.log(`   ⏳ Aguardando 3s...`);
                    await sleep(3000);
                }
            }
            catch (error) {
                retryCount++;
                console.error(`   ❌ Erro (tentativa ${retryCount}/${maxRetries}):`, error.message);
                if (error.status === 429) {
                    const waitTime = error.error?.message?.match(/(\d+\.?\d*)s/)?.[1] || 10;
                    const waitMs = Math.ceil(parseFloat(waitTime) * 1000) + 2000;
                    console.log(`   ⚠️  Rate limit. Aguardando ${Math.ceil(waitMs / 1000)}s...`);
                    await sleep(waitMs);
                }
                else if (error.status === 401 || error.status === 403) {
                    throw new Error('API Key inválida ou sem permissões');
                }
                else {
                    if (retryCount >= maxRetries) {
                        embeddings.push(...batch.map(() => []));
                        success = true;
                    }
                    else {
                        await sleep(2000 * Math.pow(2, retryCount - 1));
                    }
                }
            }
        }
    }
    console.log(`\n✅ Embeddings criados!`);
    console.log(`📊 Total de tokens usados: ${totalTokensUsed.toLocaleString()}`);
    console.log(`📊 Total de requisições: ${totalRequests}\n`);
    return embeddings;
}
async function createEmbedding(text) {
    const maxRetries = 5;
    let retryCount = 0;
    const truncatedText = text.substring(0, 6000);
    while (retryCount < maxRetries) {
        try {
            const response = await openai.embeddings.create({
                model: EMBEDDING_MODEL,
                input: truncatedText,
            });
            if (response.usage) {
                totalTokensUsed += response.usage.total_tokens;
                totalRequests++;
            }
            return response.data[0].embedding;
        }
        catch (error) {
            retryCount++;
            if (error.status === 429) {
                const waitMs = 10000;
                await sleep(waitMs);
            }
            else if (error.status === 401 || error.status === 403) {
                return [];
            }
            else {
                if (retryCount >= maxRetries)
                    return [];
                await sleep(1000 * Math.pow(2, retryCount - 1));
            }
        }
    }
    return [];
}
function cosineSimilarity(a, b) {
    if (a.length === 0 || b.length === 0)
        return 0;
    let dotProduct = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < a.length; i++) {
        dotProduct += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
    }
    return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}
