const sqlite3 = require('sqlite3').verbose();
const fs = require('fs');
const readline = require('readline');

console.log('🔄 Migrando vectors.json para SQLite...\n');

const dbPath = './data/vectors.db';
const jsonPath = './data/vectors.json';

// Remove DB antigo se existir
if (fs.existsSync(dbPath)) {
  console.log('Removendo DB antigo...');
  fs.unlinkSync(dbPath);
}

// Cria novo DB
const db = new sqlite3.Database(dbPath);

console.log('📊 Criando tabelas...');

db.serialize(() => {
  db.run(`CREATE TABLE chunks (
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
  )`);

  db.run(`CREATE INDEX idx_fileId ON chunks(fileId)`);
  db.run(`CREATE INDEX idx_category ON chunks(category)`);

  console.log('✅ Tabelas criadas\n');
  console.log('📥 Lendo vectors.json em stream...');

  let count = 0;
  let inArray = false;
  let buffer = '';
  let processed = 0;

  const stmt = db.prepare(`INSERT INTO chunks VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

  const stream = fs.createReadStream(jsonPath, { encoding: 'utf8' });
  
  stream.on('data', (chunk) => {
    buffer += chunk;
    
    // Processa objetos completos
    let braceCount = 0;
    let start = -1;
    
    for (let i = 0; i < buffer.length; i++) {
      if (buffer[i] === '{') {
        if (braceCount === 0) start = i;
        braceCount++;
      } else if (buffer[i] === '}') {
        braceCount--;
        if (braceCount === 0 && start >= 0) {
          const objStr = buffer.substring(start, i + 1);
          try {
            const obj = JSON.parse(objStr);
            
            // Converte embedding array para buffer
            const embeddingBuffer = Buffer.from(new Float32Array(obj.embedding).buffer);
            
            stmt.run(
              obj.id,
              obj.fileId,
              obj.fileName,
              obj.filePath,
              obj.fileUrl,
              obj.category,
              obj.chunkIndex,
              obj.chunkText,
              embeddingBuffer,
              obj.fileHash,
              obj.lastModified
            );
            
            processed++;
            if (processed % 1000 === 0) {
              console.log(`   ${processed} chunks migrados...`);
            }
          } catch (e) {
            // Ignora erros de parse
          }
          
          buffer = buffer.substring(i + 1);
          i = 0;
          start = -1;
        }
      }
    }
  });

  stream.on('end', () => {
    stmt.finalize();
    
    db.get('SELECT COUNT(*) as count FROM chunks', (err, row) => {
      console.log(`\n✅ Migração concluída!`);
      console.log(`   Total: ${row.count} chunks no banco`);
      
      // Compara tamanhos
      const jsonSize = fs.statSync(jsonPath).size / (1024 * 1024);
      const dbSize = fs.statSync(dbPath).size / (1024 * 1024);
      
      console.log(`\n📊 Tamanhos:`);
      console.log(`   JSON: ${jsonSize.toFixed(2)} MB`);
      console.log(`   SQLite: ${dbSize.toFixed(2)} MB`);
      console.log(`   Economia: ${((1 - dbSize/jsonSize) * 100).toFixed(1)}%`);
      
      console.log(`\n💡 Agora execute: npm start`);
      
      db.close();
    });
  });

  stream.on('error', (err) => {
    console.error('Erro:', err);
    db.close();
  });
});
