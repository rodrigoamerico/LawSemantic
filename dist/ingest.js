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
const dotenv = __importStar(require("dotenv"));
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const crypto = __importStar(require("crypto"));
const axios_1 = __importDefault(require("axios"));
const sqlite3_1 = __importDefault(require("sqlite3"));
const azureAuth_1 = require("./utils/azureAuth");
const contentExtractor_1 = require("./utils/contentExtractor");
const embeddingService_1 = require("./services/embeddingService");
dotenv.config();
const SYNC_METADATA_PATH = './data/sync-metadata.json';
const DB_PATH = './data/vectors.db';
const CHUNK_SIZE = 1000;
const CHUNK_OVERLAP = 100;
let db;
function initDatabase() {
    return new Promise((resolve, reject) => {
        db = new sqlite3_1.default.Database(DB_PATH, (err) => {
            if (err) {
                reject(err);
            }
            else {
                console.log('📊 Criando estrutura do banco...');
                db.serialize(() => {
                    db.run(`CREATE TABLE IF NOT EXISTS chunks (
            id TEXT PRIMARY KEY,
            fileId TEXT,
            fileName TEXT,
            filePath TEXT,
            fileUrl TEXT,
            category TEXT,
            chunkIndex INTEGER,
            chunkText TEXT,
            embedding BLOB,
            fileHash TEXT,
            lastModified TEXT
          )`, (err) => {
                        if (err) {
                            console.error('Erro ao criar tabela chunks:', err);
                            reject(err);
                        }
                    });
                    db.run(`CREATE INDEX IF NOT EXISTS idx_fileId ON chunks(fileId)`, (err) => {
                        if (err)
                            console.error('Erro ao criar índice fileId:', err);
                    });
                    db.run(`CREATE INDEX IF NOT EXISTS idx_category ON chunks(category)`, (err) => {
                        if (err)
                            console.error('Erro ao criar índice category:', err);
                        else {
                            console.log('✅ Estrutura criada\n');
                            resolve();
                        }
                    });
                });
            }
        });
    });
}
function insertChunksBatch(chunks) {
    return new Promise((resolve, reject) => {
        db.run('BEGIN TRANSACTION');
        const stmt = db.prepare(`INSERT OR REPLACE INTO chunks VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
        chunks.forEach(chunk => {
            const embeddingBuffer = Buffer.from(new Float32Array(chunk.embedding).buffer);
            stmt.run(chunk.id, chunk.fileId, chunk.fileName, chunk.filePath, chunk.fileUrl, chunk.category, chunk.chunkIndex, chunk.chunkText, embeddingBuffer, chunk.fileHash, chunk.lastModified);
        });
        stmt.finalize((err) => {
            if (err) {
                db.run('ROLLBACK');
                reject(err);
            }
            else {
                db.run('COMMIT', (err) => {
                    if (err)
                        reject(err);
                    else
                        resolve();
                });
            }
        });
    });
}
function deleteChunksByFileId(fileId) {
    return new Promise((resolve, reject) => {
        db.run('DELETE FROM chunks WHERE fileId = ?', [fileId], (err) => {
            if (err)
                reject(err);
            else
                resolve();
        });
    });
}
function getChunkCount() {
    return new Promise((resolve, reject) => {
        db.get('SELECT COUNT(*) as count FROM chunks', (err, row) => {
            if (err)
                reject(err);
            else
                resolve(row.count);
        });
    });
}
function splitIntoChunks(text, chunkSize, overlap) {
    const chunks = [];
    let start = 0;
    while (start < text.length) {
        const end = Math.min(start + chunkSize, text.length);
        chunks.push(text.substring(start, end));
        start += chunkSize - overlap;
    }
    return chunks;
}
async function ensureDirectoryExists(dir) {
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
}
function calculateFileHash(filePath) {
    const content = fs.readFileSync(filePath);
    return crypto.createHash('md5').update(content).digest('hex');
}
function loadSyncMetadata() {
    try {
        if (fs.existsSync(SYNC_METADATA_PATH)) {
            return JSON.parse(fs.readFileSync(SYNC_METADATA_PATH, 'utf-8'));
        }
    }
    catch (error) {
        console.log('Criando novo metadata...');
    }
    return {};
}
function saveSyncMetadata(metadata) {
    ensureDirectoryExists(path.dirname(SYNC_METADATA_PATH));
    fs.writeFileSync(SYNC_METADATA_PATH, JSON.stringify(metadata, null, 2));
}
async function downloadFile(client, driveId, itemId, localPath) {
    try {
        const tokenResponse = await client.api(`/drives/${driveId}/items/${itemId}`).get();
        const downloadUrl = tokenResponse['@microsoft.graph.downloadUrl'];
        if (downloadUrl) {
            const response = await axios_1.default.get(downloadUrl, {
                responseType: 'arraybuffer',
                timeout: 60000,
                maxContentLength: 50 * 1024 * 1024
            });
            fs.writeFileSync(localPath, response.data);
            return;
        }
        const response = await client
            .api(`/drives/${driveId}/items/${itemId}/content`)
            .responseType('arraybuffer')
            .get();
        fs.writeFileSync(localPath, Buffer.from(response));
    }
    catch (error) {
        console.error(`❌ Erro ao baixar ${itemId}:`, error.message);
        throw error;
    }
}
async function listFilesInPath(client, driveId, folderPath) {
    try {
        const encodedPath = encodeURIComponent(folderPath);
        const response = await client
            .api(`/drives/${driveId}/root:${encodedPath}:/children`)
            .get();
        let items = response.value || [];
        const files = [];
        for (const item of items) {
            if (item.folder) {
                const subPath = `${folderPath}/${item.name}`;
                const subFiles = await listFilesInPath(client, driveId, subPath);
                files.push(...subFiles);
            }
            else if (item.file) {
                files.push({
                    ...item,
                    fullPath: `${folderPath}/${item.name}`
                });
            }
        }
        return files;
    }
    catch (error) {
        console.error(`❌ Erro ao listar ${folderPath}:`, error.message);
        return [];
    }
}
function getCategoryFromPath(filePath) {
    if (filePath.includes('HTML ORIGINAL'))
        return 'Novas Normas';
    if (filePath.includes('PROJETOS DE LEI'))
        return 'PROJETOS DE LEI';
    if (filePath.includes('PROJETOS DE DECRETO'))
        return 'PROJETOS DE DECRETO';
    if (filePath.includes('PROJETOS DE RESOLUÇÃO'))
        return 'PROJETOS DE RESOLUÇÃO';
    if (filePath.includes('PROJETOS DE ELOM'))
        return 'PROJETOS DE ELOM';
    return 'Outros';
}
function needsUpdate(file, syncMetadata, localFilePath) {
    const fileId = file.id;
    const lastModified = file.lastModifiedDateTime;
    if (!syncMetadata[fileId])
        return true;
    if (!fs.existsSync(localFilePath))
        return true;
    if (syncMetadata[fileId].lastModified !== lastModified)
        return true;
    const currentHash = calculateFileHash(localFilePath);
    if (syncMetadata[fileId].hash !== currentHash)
        return true;
    return false;
}
async function processFiles() {
    console.log('🚀 Iniciando ingest direto para SQLite...\n');
    console.log(`📅 Data/Hora: ${new Date().toLocaleString('pt-BR')}\n`);
    const processStartTime = Date.now();
    // Reseta contador de tokens
    (0, embeddingService_1.resetTokenStats)();
    // Inicializa banco
    await initDatabase();
    console.log('✅ Banco inicializado\n');
    let initialCount = 0;
    try {
        initialCount = await getChunkCount();
        console.log(`📦 Chunks existentes no banco: ${initialCount}\n`);
    }
    catch (error) {
        console.log('📦 Banco vazio, iniciando do zero\n');
    }
    const client = await (0, azureAuth_1.getGraphClient)();
    const driveId = process.env.DRIVEID;
    const localDir = process.env.INGEST_LOCAL_DIR;
    const paths = process.env.SHAREPOINT_DRIVE_PATH.split(',').map(p => p.trim());
    await ensureDirectoryExists(localDir);
    const syncMetadata = loadSyncMetadata();
    const filesToProcess = [];
    let newFiles = 0;
    let updatedFiles = 0;
    let skippedFiles = 0;
    for (const folderPath of paths) {
        console.log(`📁 Verificando: ${folderPath}`);
        const files = await listFilesInPath(client, driveId, folderPath);
        console.log(`   ${files.length} arquivos`);
        for (const file of files) {
            if (!file.name.match(/\.(html|doc|docx)$/i))
                continue;
            const localFilePath = path.join(localDir, file.id);
            if (needsUpdate(file, syncMetadata, localFilePath)) {
                const isNew = !syncMetadata[file.id];
                if (isNew)
                    newFiles++;
                else
                    updatedFiles++;
                filesToProcess.push(file);
            }
            else {
                skippedFiles++;
            }
        }
    }
    console.log(`\n📊 Status:`);
    console.log(`   ✨ Novos: ${newFiles}`);
    console.log(`   🔄 Modificados: ${updatedFiles}`);
    console.log(`   ⏭️  Ignorados: ${skippedFiles}`);
    console.log(`   📝 A processar: ${filesToProcess.length}\n`);
    if (filesToProcess.length === 0) {
        console.log('✅ Tudo atualizado!');
        db.close();
        return;
    }
    let successCount = 0;
    let errorCount = 0;
    let totalChunksCreated = 0;
    for (let i = 0; i < filesToProcess.length; i++) {
        const file = filesToProcess[i];
        const progress = `[${i + 1}/${filesToProcess.length}]`;
        try {
            const localFilePath = path.join(localDir, file.id);
            console.log(`${progress} 📥 ${file.name}`);
            await downloadFile(client, driveId, file.id, localFilePath);
            const fileHash = calculateFileHash(localFilePath);
            const content = await (0, contentExtractor_1.extractContent)(localFilePath, file.file.mimeType);
            const sanitizedContent = (0, contentExtractor_1.sanitizeText)(content);
            if (sanitizedContent.length < 50) {
                console.log(`${progress} ⚠️  Conteúdo curto, pulando`);
                errorCount++;
                continue;
            }
            // Chunks
            const textChunks = splitIntoChunks(sanitizedContent, CHUNK_SIZE, CHUNK_OVERLAP);
            console.log(`${progress} ✂️  ${textChunks.length} chunks`);
            // Cria embeddings
            console.log(`${progress} 🧠 Criando embeddings...`);
            const embeddings = await (0, embeddingService_1.createEmbeddingsBatch)(textChunks);
            const chunkObjects = textChunks.map((chunk, idx) => ({
                id: `${file.id}_chunk_${idx}`,
                fileId: file.id,
                fileName: file.name,
                filePath: file.fullPath,
                fileUrl: file.webUrl,
                category: getCategoryFromPath(file.fullPath),
                chunkIndex: idx,
                chunkText: chunk,
                embedding: embeddings[idx],
                fileHash: fileHash,
                lastModified: file.lastModifiedDateTime
            }));
            // Remove chunks antigos do arquivo (se houver)
            await deleteChunksByFileId(file.id);
            // Insere novos chunks
            await insertChunksBatch(chunkObjects);
            totalChunksCreated += chunkObjects.length;
            console.log(`${progress} ✅ ${chunkObjects.length} chunks salvos`);
            syncMetadata[file.id] = {
                hash: fileHash,
                lastModified: file.lastModifiedDateTime,
                lastSync: new Date().toISOString()
            };
            successCount++;
            // Força garbage collection
            if (global.gc)
                global.gc();
        }
        catch (error) {
            console.error(`${progress} ❌ ${error.message}`);
            errorCount++;
        }
    }
    console.log(`\n📊 Resultado:`);
    console.log(`   ✅ Sucessos: ${successCount}`);
    console.log(`   ❌ Erros: ${errorCount}`);
    console.log(`   📝 Chunks criados: ${totalChunksCreated}`);
    const finalCount = await getChunkCount();
    console.log(`   💾 Total no banco: ${finalCount} chunks`);
    saveSyncMetadata(syncMetadata);
    const dbSize = fs.statSync(DB_PATH).size / (1024 * 1024);
    console.log(`   💿 Tamanho do banco: ${dbSize.toFixed(2)} MB`);
    const totalTime = (Date.now() - processStartTime) / 1000;
    const hours = Math.floor(totalTime / 3600);
    const minutes = Math.floor((totalTime % 3600) / 60);
    const seconds = Math.floor(totalTime % 60);
    console.log('\n' + '='.repeat(60));
    console.log('✅ PROCESSAMENTO CONCLUÍDO!');
    console.log('='.repeat(60));
    console.log(`📅 Finalizado em: ${new Date().toLocaleString('pt-BR')}`);
    console.log(`⏱️  Tempo total: ${hours}h ${minutes}m ${seconds}s`);
    console.log(`📁 Arquivos processados: ${successCount}/${filesToProcess.length}`);
    console.log(`💾 Total de chunks no banco: ${finalCount}`);
    // Estatísticas de tokens da OpenAI
    const tokenStats = (0, embeddingService_1.getTokenStats)();
    console.log('\n📊 CONSUMO DE TOKENS (OpenAI):');
    console.log(`   Total de tokens: ${tokenStats.totalTokens.toLocaleString()}`);
    console.log(`   Total de requisições: ${tokenStats.totalRequests}`);
    console.log(`   Média tokens/requisição: ${tokenStats.averageTokensPerRequest.toFixed(0)}`);
    // Estimativa de custo (text-embedding-3-small: $0.020 / 1M tokens)
    const estimatedCost = (tokenStats.totalTokens / 1000000) * 0.020;
    console.log(`   💰 Custo estimado: ${estimatedCost.toFixed(4)} USD`);
    console.log('='.repeat(60) + '\n');
    db.close();
}
processFiles().catch(error => {
    console.error('\n💥 Erro fatal:', error);
    if (db)
        db.close();
    process.exit(1);
});
