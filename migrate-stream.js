const sqlite3 = require('sqlite3').verbose();
const fs = require('fs');
const { Transform } = require('stream');

console.log('🔄 Migrando vectors.json para SQLite (streaming puro)...\n');

const dbPath = './data/vectors.db';
const jsonPath = './data/vectors.json';

// Remove DB antigo
if (fs.existsSync(dbPath)) {
  console.log('🗑️ Removendo banco antigo...');
  fs.unlinkSync(dbPath);
}

const db = new sqlite3.Database(dbPath);

// Configurações para performance e estabilidade
db.serialize(() => {
  db.run('PRAGMA journal_mode = WAL');
  db.run('PRAGMA synchronous = NORMAL');

  db.run(`
    CREATE TABLE chunks (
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
    )
  `);

  db.run(`CREATE INDEX idx_fileId ON chunks(fileId)`);
  db.run(`CREATE INDEX idx_category ON chunks(category)`);

  console.log('✅ Banco criado\n');
});

/**
 * Extrator de objetos JSON em streaming
 * Funciona para arrays grandes sem carregar tudo em memória
 */
class JSONObjectExtractor extends Transform {
  constructor() {
    super({ objectMode: true });
    this.buffer = '';
    this.depth = 0;
    this.inString = false;
    this.escape = false;
    this.objectStart = -1;
  }

  _transform(chunk, encoding, callback) {
    const str = chunk.toString();

    for (let i = 0; i < str.length; i++) {
      const char = str[i];

      if (char === '"' && !this.escape) {
        this.inString = !this.inString;
      }

      this.escape = (char === '\\' && !this.escape);

      if (!this.inString) {
        if (char === '{') {
          if (this.depth === 0) {
            this.objectStart = this.buffer.length;
          }
          this.depth++;
        } else if (char === '}') {
          this.depth--;
          if (this.depth === 0 && this.objectStart >= 0) {
            this.buffer += char;
            const objStr = this.buffer.substring(this.objectStart);

            try {
              const obj = JSON.parse(objStr);
              this.push(obj);
            } catch {
              // ignora JSON inválido
            }

            this.buffer = '';
            this.objectStart = -1;
            continue;
          }
        }
      }

      if (this.depth > 0) {
        this.buffer += char;
      }

      if (this.buffer.length > 100_000 && this.depth === 0) {
        this.buffer = '';
      }
    }

    callback();
  }
}

async function migrate() {
  console.log('📥 Processando JSON em streaming...\n');

  let processed = 0;
  let batch = [];
  const BATCH_SIZE = 1000;
  const startTime = Date.now();

  const stmt = db.prepare(`
    INSERT OR IGNORE INTO chunks
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  function insertBatch() {
    return new Promise((resolve, reject) => {
      if (batch.length === 0) return resolve();

      db.serialize(() => {
        db.run('BEGIN TRANSACTION');

        for (const obj of batch) {
          const embeddingBuffer = Buffer.from(
            new Float32Array(obj.embedding).buffer
          );

          stmt.run(
            obj.id,
            obj.fileId || '',
            obj.fileName || '',
            obj.filePath || '',
            obj.fileUrl || '',
            obj.category || '',
            obj.chunkIndex || 0,
            obj.chunkText || '',
            embeddingBuffer,
            obj.fileHash || '',
            obj.lastModified || ''
          );
        }

        db.run('COMMIT', err => {
          if (err) return reject(err);

          processed += batch.length;
          const elapsed = ((Date.now() - startTime) / 1000).toFixed(0);
          process.stdout.write(
            `\r   Processados: ${processed} chunks - ${elapsed}s`
          );

          batch = [];
          resolve();
        });
      });
    });
  }

  const extractor = new JSONObjectExtractor();
  const readStream = fs.createReadStream(jsonPath, {
    highWaterMark: 64 * 1024 // 64 KB
  });

  extractor.on('data', async obj => {
    batch.push(obj);

    if (batch.length >= BATCH_SIZE) {
      extractor.pause();
      await insertBatch();
      extractor.resume();
    }
  });

  extractor.on('end', async () => {
    await insertBatch();
    stmt.finalize();

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log(`\n\n✅ Migração concluída em ${elapsed}s!`);

    db.get('SELECT COUNT(*) as count FROM chunks', (err, row) => {
      if (err) throw err;

      console.log(`   Total: ${row.count} chunks`);

      const jsonSize = fs.statSync(jsonPath).size / (1024 * 1024);
      const dbSize = fs.statSync(dbPath).size / (1024 * 1024);

      console.log(`\n📊 Tamanhos:`);
      console.log(`   JSON: ${jsonSize.toFixed(2)} MB`);
      console.log(`   SQLite: ${dbSize.toFixed(2)} MB`);
      console.log(
        `   Redução: ${((1 - dbSize / jsonSize) * 100).toFixed(1)}%`
      );

      console.log(`\n💡 Pronto! Execute: npm start`);
      db.close();
    });
  });

  extractor.on('error', err => {
    console.error('\n❌ Erro:', err);
    db.close();
  });

  readStream.pipe(extractor);
}

migrate();

