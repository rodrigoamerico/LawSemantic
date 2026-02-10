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
exports.extractContent = extractContent;
exports.sanitizeText = sanitizeText;
const cheerio = __importStar(require("cheerio"));
const mammoth_1 = __importDefault(require("mammoth"));
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
// Tenta múltiplas estratégias para extrair texto de DOC
async function extractFromDoc(filePath) {
    try {
        // Estratégia 1: Mammoth (funciona melhor com DOCX)
        const result = await mammoth_1.default.extractRawText({ path: filePath });
        if (result.value && result.value.length > 50) {
            return result.value;
        }
    }
    catch (error) {
        // Ignora erro e tenta próxima estratégia
    }
    try {
        // Estratégia 2: Lê como texto com encoding correto
        const buffer = fs.readFileSync(filePath);
        // Tenta UTF-8 primeiro
        let text = buffer.toString('utf8');
        // Se tiver muitos caracteres estranhos, tenta latin1
        const strangeChars = text.match(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g);
        if (strangeChars && strangeChars.length > text.length * 0.1) {
            text = buffer.toString('latin1');
        }
        // Remove apenas caracteres de controle (mantém acentos)
        text = text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ' ');
        text = text.replace(/\s+/g, ' ').trim();
        if (text.length > 50) {
            return text;
        }
    }
    catch (error) {
        // Ignora erro
    }
    return '';
}
async function extractContent(filePath, mimeType) {
    try {
        if (mimeType.includes('html') || filePath.toLowerCase().endsWith('.html')) {
            const html = fs.readFileSync(filePath, 'utf-8');
            const $ = cheerio.load(html);
            // Remove scripts e styles
            $('script, style').remove();
            // Extrai texto
            return $('body').text().replace(/\s+/g, ' ').trim();
        }
        else if (mimeType.includes('word') ||
            filePath.toLowerCase().endsWith('.docx') ||
            filePath.toLowerCase().endsWith('.doc')) {
            return await extractFromDoc(filePath);
        }
        // Fallback para tentar ler como texto
        return fs.readFileSync(filePath, 'utf-8').replace(/\s+/g, ' ').trim();
    }
    catch (error) {
        console.error(`Erro ao extrair conteúdo de ${path.basename(filePath)}:`, error);
        return '';
    }
}
function sanitizeText(text) {
    // Remove APENAS caracteres de controle, MANTÉM acentos e caracteres especiais
    return text
        .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '') // Remove controle
        .replace(/\s+/g, ' ') // Normaliza espaços
        .substring(0, 8000) // Limita tamanho
        .trim();
}
