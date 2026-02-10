require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mammoth = require('mammoth');
const cheerio = require('cheerio');

console.log('🔍 Diagnóstico de Extração de Conteúdo\n');

const localDir = './data/files';

if (!fs.existsSync(localDir)) {
  console.error('❌ Pasta data/files não existe');
  process.exit(1);
}

const files = fs.readdirSync(localDir);
console.log(`📁 ${files.length} arquivos na pasta data/files\n`);

// Testa os primeiros 5 arquivos
const testFiles = files.slice(0, 5);

async function testExtraction(filePath, fileName) {
  console.log(`\n📄 Testando: ${fileName}`);
  console.log(`   Tamanho: ${(fs.statSync(filePath).size / 1024).toFixed(2)} KB`);
  
  try {
    // Detecta tipo pelo conteúdo
    const buffer = fs.readFileSync(filePath);
    const firstBytes = buffer.toString('utf8', 0, 100);
    
    let content = '';
    
    if (firstBytes.includes('<!DOCTYPE') || firstBytes.includes('<html')) {
      console.log('   Tipo: HTML');
      const html = fs.readFileSync(filePath, 'utf-8');
      const $ = cheerio.load(html);
      $('script, style').remove();
      content = $('body').text().replace(/\s+/g, ' ').trim();
    } else if (buffer[0] === 0x50 && buffer[1] === 0x4B) {
      console.log('   Tipo: DOCX (ZIP)');
      const result = await mammoth.extractRawText({ path: filePath });
      content = result.value.replace(/\s+/g, ' ').trim();
    } else {
      console.log('   Tipo: DOC antigo (raw text)');
      const text = buffer.toString('utf8');
      const words = text.match(/[a-zA-ZÀ-ÿ]{3,}/g);
      if (words && words.length > 10) {
        content = words.join(' ');
      }
    }
    
    if (content.length > 0) {
      console.log(`   ✅ Extraído: ${content.length} caracteres`);
      console.log(`   Preview: "${content.substring(0, 100)}..."`);
      return true;
    } else {
      console.log('   ❌ Conteúdo vazio após extração');
      return false;
    }
  } catch (error) {
    console.log(`   ❌ Erro: ${error.message}`);
    return false;
  }
}

async function runTests() {
  let success = 0;
  let failed = 0;
  
  for (const fileName of testFiles) {
    const filePath = path.join(localDir, fileName);
    const result = await testExtraction(filePath, fileName);
    
    if (result) {
      success++;
    } else {
      failed++;
    }
  }
  
  console.log('\n' + '='.repeat(50));
  console.log(`✅ Sucessos: ${success}/${testFiles.length}`);
  console.log(`❌ Falhas: ${failed}/${testFiles.length}`);
  
  if (failed > 0) {
    console.log('\n💡 Possíveis problemas:');
    console.log('   1. Arquivos corrompidos no download');
    console.log('   2. Formato não suportado');
    console.log('   3. Arquivos vazios');
    console.log('\n🔧 Solução:');
    console.log('   rm -rf data/files data/vectors.json data/sync-metadata.json');
    console.log('   npm run ingest:chunked');
  }
}

runTests();
