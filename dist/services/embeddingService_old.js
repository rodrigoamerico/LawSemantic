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
exports.createEmbeddingsBatch = createEmbeddingsBatch;
exports.createEmbedding = createEmbedding;
exports.cosineSimilarity = cosineSimilarity;
const openai_1 = __importDefault(require("openai"));
const dotenv = __importStar(require("dotenv"));
// Garante que o .env seja carregado
dotenv.config();
const openai = new openai_1.default({
    apiKey: process.env.OPENAI_API_KEY,
});
// MODELO PADRÃO: text-embedding-ada-002 (mais compatível)
const EMBEDDING_MODEL = 'text-embedding-ada-002';
// Função para aguardar (sleep)
function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}
// Processa embeddings em lotes menores com retry e rate limiting
async function createEmbeddingsBatch(texts) {
    const embeddings = [];
    const batchSize = 10; // Reduzido para 10 textos por vez
    const maxRetries = 5;
    console.log(`🧠 Processando ${texts.length} textos em lotes de ${batchSize}...`);
    console.log(`📌 Usando modelo: ${EMBEDDING_MODEL}\n`);
    for (let i = 0; i < texts.length; i += batchSize) {
        const batch = texts.slice(i, i + batchSize);
        const batchNum = Math.floor(i / batchSize) + 1;
        const totalBatches = Math.ceil(texts.length / batchSize);
        // Trunca textos para evitar exceder limites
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
                // Delay maior entre lotes para respeitar rate limit
                if (i + batchSize < texts.length) {
                    console.log(`   ⏳ Aguardando 3s para respeitar rate limit...`);
                    await sleep(3000); // 3 segundos entre lotes
                }
            }
            catch (error) {
                retryCount++;
                console.error(`   ❌ Erro (tentativa ${retryCount}/${maxRetries}):`, error.message);
                if (error.status === 429 || error.message?.includes('Rate limit')) {
                    // Rate limit atingido
                    const waitTime = error.error?.message?.match(/(\d+\.?\d*)s/)?.[1] || 10;
                    const waitMs = Math.ceil(parseFloat(waitTime) * 1000) + 2000; // Adiciona 2s extra
                    console.log(`   ⚠️  Rate limit atingido. Aguardando ${Math.ceil(waitMs / 1000)}s...`);
                    await sleep(waitMs);
                }
                else if (error.status === 401) {
                    console.error('\n❌ ERRO CRÍTICO: API Key inválida ou sem permissões!');
                    console.error('Verifique:');
                    console.error('1. Se sua OPENAI_API_KEY está correta no arquivo .env');
                    console.error('2. Se a key tem permissões para criar embeddings');
                    console.error('3. Se a key não expirou');
                    console.error('\nAcesse: https://platform.openai.com/api-keys\n');
                    throw new Error('API Key inválida - verifique suas credenciais OpenAI');
                }
                else if (error.status === 403 || error.message?.includes('insufficient permissions')) {
                    console.error('\n❌ ERRO: Sua API key não tem permissões suficientes');
                    console.error('A chave precisa ter permissão para usar modelos de embedding');
                    console.error('Acesse: https://platform.openai.com/api-keys');
                    console.error('E crie uma nova chave com permissões completas\n');
                    throw new Error('API Key sem permissões suficientes');
                }
                else {
                    if (retryCount >= maxRetries) {
                        console.log(`   ⚠️  Falha após ${maxRetries} tentativas. Adicionando embeddings vazios para este lote.`);
                        embeddings.push(...batch.map(() => []));
                        success = true; // Marca como sucesso para continuar
                    }
                    else {
                        const backoffTime = 2000 * Math.pow(2, retryCount - 1); // Backoff exponencial
                        console.log(`   ⏳ Aguardando ${backoffTime / 1000}s antes de tentar novamente...`);
                        await sleep(backoffTime);
                    }
                }
            }
        }
    }
    console.log(`✅ Embeddings criados com sucesso!\n`);
    return embeddings;
}
async function createEmbedding(text) {
    const maxRetries = 5;
    let retryCount = 0;
    // Limita o tamanho do texto
    const truncatedText = text.substring(0, 6000);
    while (retryCount < maxRetries) {
        try {
            const response = await openai.embeddings.create({
                model: EMBEDDING_MODEL,
                input: truncatedText,
            });
            return response.data[0].embedding;
        }
        catch (error) {
            retryCount++;
            if (error.status === 429) {
                const waitTime = error.error?.message?.match(/(\d+\.?\d*)s/)?.[1] || 10;
                const waitMs = Math.ceil(parseFloat(waitTime) * 1000) + 2000;
                console.log(`⚠️ Rate limit na busca. Aguardando ${Math.ceil(waitMs / 1000)}s...`);
                await sleep(waitMs);
            }
            else if (error.status === 401 || error.status === 403) {
                console.error('❌ Erro de autenticação/permissão na busca:', error.message);
                return [];
            }
            else {
                console.error('Erro ao criar embedding:', error.message);
                if (retryCount >= maxRetries) {
                    return [];
                }
                await sleep(1000 * Math.pow(2, retryCount - 1));
            }
        }
    }
    return [];
}
// Calcula similaridade de cosseno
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
