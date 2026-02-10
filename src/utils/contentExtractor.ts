import * as cheerio from 'cheerio';
import mammoth from 'mammoth';
import * as fs from 'fs';
import * as path from 'path';

// Tenta múltiplas estratégias para extrair texto de DOC
async function extractFromDoc(filePath: string): Promise<string> {
  try {
    // Estratégia 1: Mammoth (funciona melhor com DOCX e alguns DOC)
    const result = await mammoth.extractRawText({ path: filePath });
    if (result.value && result.value.length > 50) {
      const cleanText = result.value.replace(/\s+/g, ' ').trim();
      // Verifica se não é lixo binário
      const readableChars = cleanText.match(/[a-zA-ZÀ-ÿ]/g);
      if (readableChars && readableChars.length > cleanText.length * 0.5) {
        return cleanText;
      }
    }
  } catch (error) {
    // Ignora erro e tenta próxima estratégia
  }

  try {
    // Estratégia 2: Detecta e remove headers binários de DOC
    const buffer = fs.readFileSync(filePath);
    
    // Detecta formato DOC antigo pelo header
    const isDOC = buffer[0] === 0xD0 && buffer[1] === 0xCF; // ÐÏ
    
    if (isDOC) {
      // Para DOC antigo, pula o header e tenta extrair texto
      // Procura por sequências de texto legível
      const text = buffer.toString('latin1');
      const chunks: string[] = [];
      let currentChunk = '';
      
      for (let i = 512; i < text.length; i++) { // Pula header (~512 bytes)
        const char = text[i];
        const code = char.charCodeAt(0);
        
        // Aceita apenas caracteres imprimíveis e acentuados
        if ((code >= 32 && code <= 126) || (code >= 160 && code <= 255)) {
          currentChunk += char;
        } else {
          if (currentChunk.length > 3) {
            chunks.push(currentChunk);
          }
          currentChunk = '';
        }
      }
      
      if (currentChunk.length > 3) {
        chunks.push(currentChunk);
      }
      
      // Junta chunks e limpa
      const extracted = chunks.join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      
      // Verifica qualidade
      const words = extracted.match(/[a-zA-ZÀ-ÿ]{3,}/g);
      if (words && words.length > 20) {
        return extracted;
      }
    } else {
      // Não é DOC binário, tenta UTF-8
      let text = buffer.toString('utf8');
      
      // Se tiver muitos caracteres estranhos, tenta latin1
      const strangeChars = text.match(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g);
      if (strangeChars && strangeChars.length > text.length * 0.1) {
        text = buffer.toString('latin1');
      }
      
      // Remove apenas caracteres de controle
      text = text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      
      if (text.length > 50) {
        return text;
      }
    }
  } catch (error) {
    console.error('Erro na extração DOC:', error);
  }

  return '';
}

export async function extractContent(filePath: string, mimeType: string): Promise<string> {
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
  } catch (error) {
    console.error(`Erro ao extrair conteúdo de ${path.basename(filePath)}:`, error);
    return '';
  }
}

export function sanitizeText(text: string): string {
  // Remove APENAS caracteres de controle, MANTÉM acentos e caracteres especiais
  return text
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '') // Remove controle
    .replace(/\s+/g, ' ') // Normaliza espaços
    .substring(0, 8000) // Limita tamanho
    .trim();
}
