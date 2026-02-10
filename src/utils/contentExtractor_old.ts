import * as cheerio from 'cheerio';
import mammoth from 'mammoth';
import * as fs from 'fs';
import * as path from 'path';

// Tenta múltiplas estratégias para extrair texto de DOC
async function extractFromDoc(filePath: string): Promise<string> {
  try {
    // Estratégia 1: Mammoth (funciona melhor com DOCX)
    const result = await mammoth.extractRawText({ path: filePath });
    if (result.value && result.value.length > 50) {
      return result.value;
    }
  } catch (error) {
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
  } catch (error) {
    // Ignora erro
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
