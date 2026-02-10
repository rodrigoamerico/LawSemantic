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
const express_1 = __importDefault(require("express"));
const dotenv = __importStar(require("dotenv"));
const sqlite3_1 = __importDefault(require("sqlite3"));
const embeddingService_1 = require("./services/embeddingService");
dotenv.config();
const app = (0, express_1.default)();
const PORT = parseInt(process.env.PORT || '3333', 10);
app.use(express_1.default.json());
app.use(express_1.default.static('public'));
function highlightMatches(text, query) {
    const words = query.toLowerCase().split(/\s+/).filter(w => w.length > 2);
    let highlighted = text;
    for (const word of words) {
        const regex = new RegExp(`\\b(${word}\\w*)\\b`, 'gi');
        highlighted = highlighted.replace(regex, '<mark>$1</mark>');
    }
    return highlighted;
}
const dbPath = './data/vectors.db';
let db;
// Cache de resultados processados
const searchCache = new Map();
const CACHE_TTL = 10 * 60 * 1000;
function initDatabase() {
    return new Promise((resolve, reject) => {
        db = new sqlite3_1.default.Database(dbPath, (err) => {
            if (err)
                reject(err);
            else {
                console.log('✅ Banco conectado');
                resolve();
            }
        });
    });
}
function loadAllChunks(category) {
    return new Promise((resolve, reject) => {
        let query = 'SELECT * FROM chunks';
        const params = [];
        if (category && category !== 'Todos') {
            // Normaliza a categoria para buscar (case-insensitive e aceita variações)
            const normalized = category.toUpperCase();
            if (normalized.includes('DECRETO')) {
                query += ' WHERE UPPER(category) LIKE ?';
                params.push('%DECRETO%');
            }
            else if (normalized.includes('ELOM')) {
                query += ' WHERE UPPER(category) LIKE ?';
                params.push('%ELOM%');
            }
            else if (normalized.includes('LEI')) {
                query += ' WHERE UPPER(category) LIKE ?';
                params.push('%LEI%');
            }
            else if (normalized.includes('RESOLUÇ')) {
                query += ' WHERE UPPER(category) LIKE ?';
                params.push('%RESOLU%');
            }
            else if (normalized.includes('NORMAS')) {
                query += ' WHERE UPPER(category) LIKE ?';
                params.push('%NORMAS%');
            }
            else {
                query += ' WHERE category = ?';
                params.push(category);
            }
        }
        query += ' ORDER BY fileId, chunkIndex';
        db.all(query, params, (err, rows) => {
            if (err) {
                reject(err);
            }
            else {
                const chunks = rows.map(row => ({
                    ...row,
                    embedding: Array.from(new Float32Array(row.embedding.buffer))
                }));
                resolve(chunks);
            }
        });
    });
}
function cleanText(text) {
    // Remove caracteres de controle e binários
    return text
        .replace(/[\x00-\x1F\x7F-\x9F]/g, ' ')
        .replace(/[^\x20-\x7E\xA0-\xFF]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}
function isValidText(text) {
    // Verifica se o texto é legível (não é lixo binário)
    if (!text || text.length < 10)
        return false;
    // Conta caracteres legíveis (letras, números, pontuação comum, espaços)
    const readable = text.match(/[a-zA-ZÀ-ÿ0-9\s.,;:!?()\-]/g);
    const readableCount = readable ? readable.length : 0;
    const readableRatio = readableCount / text.length;
    // Aceita se mais de 50% é legível
    if (readableRatio < 0.50)
        return false;
    // Verifica se tem palavras reais (mínimo 5 palavras de 3+ letras)
    const words = text.match(/[a-zA-ZÀ-ÿ]{3,}/g);
    if (!words || words.length < 5)
        return false;
    // Verifica se não tem muitos caracteres de controle ou especiais estranhos
    const controlChars = text.match(/[\x00-\x1F\x7F-\x9F]/g);
    if (controlChars && controlChars.length > text.length * 0.1)
        return false;
    return true;
}
function findSentenceStart(text) {
    // Remove espaços extras
    text = text.trim();
    // Se o texto já começa com letra maiúscula, está bom
    if (/^[A-ZÀ-Ü]/.test(text)) {
        return text;
    }
    // Procura o primeiro ponto final seguido de espaço e letra maiúscula
    const sentenceMatch = text.match(/\.\s+([A-ZÀ-Ü][^\.]*)$/);
    if (sentenceMatch && sentenceMatch.index !== undefined) {
        return text.substring(sentenceMatch.index + 2).trim(); // +2 para pular ". "
    }
    // Se não encontrar ponto, procura primeira palavra que começa com maiúscula
    const firstCapitalMatch = text.match(/\s+([A-ZÀ-Ü]\w+)/);
    if (firstCapitalMatch && firstCapitalMatch.index !== undefined) {
        return text.substring(firstCapitalMatch.index).trim();
    }
    // Último recurso: remove até a primeira palavra completa
    const firstWordBoundary = text.search(/\s/);
    if (firstWordBoundary > 0 && firstWordBoundary < 20) {
        return text.substring(firstWordBoundary).trim();
    }
    return text;
}
function extractBestExcerpt(chunks, bestChunk) {
    // Pega chunks vizinhos para contexto
    const fileChunks = chunks.filter(c => c.fileId === bestChunk.fileId);
    let combinedText = bestChunk.chunkText;
    // Adiciona chunk anterior para contexto completo
    const prevChunk = fileChunks.find(c => c.chunkIndex === bestChunk.chunkIndex - 1);
    if (prevChunk) {
        // Pega TODO o chunk anterior se for pequeno, senão pega metade
        if (prevChunk.chunkText.length < 500) {
            combinedText = prevChunk.chunkText + ' ' + combinedText;
        }
        else {
            const prevEnd = prevChunk.chunkText.substring(prevChunk.chunkText.length - 400);
            combinedText = prevEnd + ' ' + combinedText;
        }
    }
    // Adiciona próximo chunk
    const nextChunk = fileChunks.find(c => c.chunkIndex === bestChunk.chunkIndex + 1);
    if (nextChunk) {
        const nextStart = nextChunk.chunkText.substring(0, 400);
        combinedText = combinedText + ' ' + nextStart;
    }
    // Limpa
    combinedText = cleanText(combinedText);
    // Valida
    if (!isValidText(combinedText)) {
        combinedText = cleanText(bestChunk.chunkText);
        if (!isValidText(combinedText)) {
            return '[Conteúdo binário - arquivo em formato não suportado]';
        }
    }
    // ESTRATÉGIA AGRESSIVA: Procura início de ARTIGO, PARÁGRAFO ou FRASE
    let startPos = 0;
    let foundGoodStart = false;
    // 1. Procura por "Art." ou "Artigo" (comum em leis)
    const artMatch = combinedText.match(/\b(Art\.|Artigo)\s+\d+/i);
    if (artMatch && artMatch.index !== undefined && artMatch.index < 300) {
        startPos = artMatch.index;
        foundGoodStart = true;
    }
    // 2. Se não achou artigo, procura parágrafo
    if (!foundGoodStart) {
        const paraMatch = combinedText.match(/§\s*\d+|Parágrafo\s+único/i);
        if (paraMatch && paraMatch.index !== undefined && paraMatch.index < 300) {
            startPos = paraMatch.index;
            foundGoodStart = true;
        }
    }
    // 3. Se não achou, procura ponto final + maiúscula (início de frase)
    if (!foundGoodStart) {
        const sentences = combinedText.match(/\.\s+[A-ZÀ-Ü][a-zà-ÿ]/g);
        if (sentences && sentences.length > 0) {
            // Pega a primeira frase que não está no começo (para ter contexto)
            const firstSentence = combinedText.indexOf(sentences[0]);
            if (firstSentence > 0 && firstSentence < 200) {
                startPos = firstSentence + 2; // +2 para pular ". "
                foundGoodStart = true;
            }
            else if (sentences.length > 1) {
                // Ou pega a segunda frase
                const secondSentence = combinedText.indexOf(sentences[1]);
                if (secondSentence < 300) {
                    startPos = secondSentence + 2;
                    foundGoodStart = true;
                }
            }
        }
    }
    // 4. Se ainda não achou, procura qualquer palavra começando com maiúscula
    if (!foundGoodStart) {
        const capitalMatch = combinedText.match(/\s+[A-ZÀ-Ü][a-zà-ÿ]{2,}/);
        if (capitalMatch && capitalMatch.index !== undefined && capitalMatch.index < 150) {
            startPos = capitalMatch.index + 1; // +1 para pular o espaço
            foundGoodStart = true;
        }
    }
    // 5. Último recurso: se começar com palavra incompleta, pula até próximo espaço
    if (!foundGoodStart && startPos === 0) {
        // Verifica se primeira palavra parece incompleta (começa com minúscula)
        if (/^[a-zà-ÿ]/.test(combinedText)) {
            const firstSpace = combinedText.indexOf(' ');
            if (firstSpace > 0 && firstSpace < 30) {
                startPos = firstSpace + 1;
            }
        }
    }
    combinedText = combinedText.substring(startPos).trim();
    // Limita a 500 caracteres terminando em pontuação
    if (combinedText.length > 500) {
        const truncated = combinedText.substring(0, 500);
        // Procura última pontuação
        let lastEnd = -1;
        for (const punct of ['. ', '! ', '? ']) {
            const idx = truncated.lastIndexOf(punct);
            if (idx > lastEnd && idx > 350) {
                lastEnd = idx;
            }
        }
        if (lastEnd > 350) {
            return truncated.substring(0, lastEnd + 1).trim();
        }
        // Corta em espaço
        const lastSpace = truncated.lastIndexOf(' ', 480);
        if (lastSpace > 400) {
            return truncated.substring(0, lastSpace).trim() + '...';
        }
        return truncated.trim() + '...';
    }
    return combinedText;
}
function formatCategoryDisplay(category) {
    const normalized = category.toUpperCase();
    if (normalized.includes('RESOLUÇ'))
        return 'Projetos de Resolução';
    if (normalized.includes('DECRETO'))
        return 'Projetos de Decreto';
    if (normalized.includes('ELOM'))
        return 'Projetos de Elom';
    if (normalized.includes('LEI'))
        return 'Projetos de Lei';
    if (normalized.includes('NORMAS'))
        return 'Novas Normas';
    // Capitaliza
    return category.toLowerCase()
        .split(' ')
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
}
app.post('/api/search', async (req, res) => {
    try {
        const { query, category, page = 1, pageSize = 10 } = req.body;
        console.log(`\n🔍 Busca: "${query}" | Categoria: ${category || 'Todos'} | Página: ${page}`);
        if (!query || query.trim().length === 0) {
            return res.status(400).json({ error: 'Query obrigatória' });
        }
        const startTime = Date.now();
        const cacheKey = `${query.toLowerCase().trim()}_${category}`;
        // Verifica cache
        const cached = searchCache.get(cacheKey);
        if (cached && (Date.now() - cached.timestamp) < CACHE_TTL) {
            console.log('   ⚡ Cache hit');
            const start = (page - 1) * pageSize;
            const end = start + pageSize;
            const paginated = cached.results.slice(start, end);
            console.log(`   Retornando ${paginated.length} resultados da página ${page}`);
            console.log(`   ⏱️  ${Date.now() - startTime}ms`);
            // CORREÇÃO: Mesma estrutura da resposta principal
            return res.json({
                results: paginated.map(r => ({
                    fileId: r.fileId,
                    fileName: r.fileName,
                    fileUrl: r.fileUrl,
                    category: r.category,
                    chunks: [{
                            text: r.excerpt,
                            similarity: r.similarity
                        }]
                })),
                total: cached.results.length,
                page,
                pageSize,
                totalPages: Math.ceil(cached.results.length / pageSize)
            });
        }
        try {
            // Carrega chunks
            console.log('   📊 Carregando chunks...');
            const allChunks = await loadAllChunks(category);
            console.log(`   ${allChunks.length} chunks carregados`);
            // Cria embedding
            console.log('   🧠 Criando embedding...');
            const queryEmbedding = await (0, embeddingService_1.createEmbedding)(query);
            if (queryEmbedding.length === 0) {
                console.error('   ❌ Embedding vazio retornado');
                return res.status(500).json({ error: 'Erro ao criar embedding da busca' });
            }
            console.log(`   ✓ Embedding criado (${queryEmbedding.length} dims)`);
            // Calcula similaridades
            console.log('   🔢 Calculando similaridades...');
            const similarities = allChunks.map(chunk => ({
                chunk,
                similarity: (0, embeddingService_1.cosineSimilarity)(queryEmbedding, chunk.embedding)
            }));
            // Análise estatística para threshold inteligente
            const sims = similarities.map(s => s.similarity);
            const mean = sims.reduce((a, b) => a + b, 0) / sims.length;
            const variance = sims.reduce((sq, n) => sq + Math.pow(n - mean, 2), 0) / sims.length;
            const stdDev = Math.sqrt(variance);
            // Threshold adaptativo: média + 2.5 desvios padrão (top ~1%)
            const adaptiveThreshold = Math.max(0.58, mean + (2.5 * stdDev));
            console.log(`   Média: ${(mean * 100).toFixed(2)}%`);
            console.log(`   Desvio: ${(stdDev * 100).toFixed(2)}%`);
            console.log(`   Threshold: ${(adaptiveThreshold * 100).toFixed(2)}%`);
            // Filtra e agrupa por arquivo (APENAS O MELHOR chunk por arquivo)
            const fileResults = new Map();
            for (const item of similarities) {
                if (item.similarity >= adaptiveThreshold) {
                    const existing = fileResults.get(item.chunk.fileId);
                    if (!existing || item.similarity > existing.similarity) {
                        try {
                            const excerpt = extractBestExcerpt(allChunks, item.chunk);
                            fileResults.set(item.chunk.fileId, {
                                fileId: item.chunk.fileId,
                                fileName: item.chunk.fileName,
                                fileUrl: item.chunk.fileUrl,
                                category: formatCategoryDisplay(item.chunk.category),
                                excerpt: highlightMatches(excerpt, query),
                                similarity: item.similarity
                            });
                        }
                        catch (excerptError) {
                            console.error(`   ⚠️ Erro ao extrair trecho de ${item.chunk.fileName}:`, excerptError.message);
                            // Continua com próximo chunk
                        }
                    }
                }
            }
            // Converte para array e ordena
            const results = Array.from(fileResults.values())
                .sort((a, b) => b.similarity - a.similarity)
                .slice(0, 500); // Limita a top 500 documentos
            console.log(`   📁 ${results.length} documentos únicos encontrados`);
            console.log(`   ⏱️  ${Date.now() - startTime}ms`);
            // Salva em cache
            searchCache.set(cacheKey, { results, timestamp: Date.now() });
            // Pagina
            const start = (page - 1) * pageSize;
            const end = start + pageSize;
            const paginated = results.slice(start, end);
            res.json({
                results: paginated.map(r => ({
                    fileId: r.fileId,
                    fileName: r.fileName,
                    fileUrl: r.fileUrl,
                    category: r.category,
                    chunks: [{
                            text: r.excerpt,
                            similarity: r.similarity
                        }]
                })),
                total: results.length,
                page,
                pageSize,
                totalPages: Math.ceil(results.length / pageSize)
            });
        }
        catch (innerError) {
            console.error('   ❌ Erro interno:', innerError.message);
            console.error('   Stack:', innerError.stack);
            throw innerError;
        }
    }
    catch (error) {
        console.error('❌ Erro na busca:', error.message);
        console.error('Stack completo:', error.stack);
        res.status(500).json({
            error: 'Erro ao realizar busca',
            details: error.message
        });
    }
});
app.get('/api/categories', async (req, res) => {
    try {
        const categories = await new Promise((resolve, reject) => {
            db.all('SELECT DISTINCT category FROM chunks', (err, rows) => {
                if (err)
                    reject(err);
                else
                    resolve(rows.map(r => r.category));
            });
        });
        // Função para formatar categoria
        const formatCategory = (cat) => {
            // Normaliza variações
            const normalized = cat.toUpperCase();
            if (normalized.includes('RESOLUÇ')) {
                return 'Projetos de Resolução';
            }
            else if (normalized.includes('DECRETO')) {
                return 'Projetos de Decreto';
            }
            else if (normalized.includes('ELOM')) {
                return 'Projetos de Elom';
            }
            else if (normalized.includes('LEI')) {
                return 'Projetos de Lei';
            }
            else if (normalized.includes('NORMAS')) {
                return 'Novas Normas';
            }
            // Para outros casos, capitaliza corretamente
            return cat.toLowerCase()
                .split(' ')
                .map(word => word.charAt(0).toUpperCase() + word.slice(1))
                .join(' ');
        };
        const formatted = [...new Set(categories.map(formatCategory))]
            .sort();
        res.json({ categories: ['Todos', ...formatted] });
    }
    catch (error) {
        res.status(500).json({ error: 'Erro ao obter categorias' });
    }
});
initDatabase()
    .then(() => {
    app.listen(PORT, '0.0.0.0', () => {
        console.log(`🚀 Servidor na porta ${PORT}`);
        console.log(`   http://localhost:${PORT}`);
    });
})
    .catch(err => {
    console.error('❌ Erro ao conectar banco:', err);
    process.exit(1);
});
