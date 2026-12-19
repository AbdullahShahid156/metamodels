const axios = require('axios');
const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);

const OLLAMA_URL = (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '');
const OLLAMA_BIN = process.env.OLLAMA_BIN || 'ollama';
const MODELS_DIR = process.env.MODELS_DIR || path.join(__dirname, '..', 'models');
const IPFS_GATEWAY = (process.env.IPFS_GATEWAY || 'https://gateway.pinata.cloud/ipfs').replace(/\/+$/, '');
const MAX_MODEL_BYTES = Number.parseInt(process.env.MAX_MODEL_BYTES || String(4 * 1024 * 1024 * 1024), 10);
const MAX_TOKENS = Number.parseInt(process.env.OLLAMA_MAX_TOKENS || '256', 10);
const CHAT_TIMEOUT_MS = Number.parseInt(process.env.OLLAMA_TIMEOUT_MS || '180000', 10);
const CREATE_TIMEOUT_MS = Number.parseInt(process.env.OLLAMA_CREATE_TIMEOUT_MS || '600000', 10);

function modelNameForListing(listingId) {
  const safe = String(listingId || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 20).toLowerCase();
  return `mm_${safe}`;
}

function normalizeCid(value) {
  if (!value) return null;
  let cid = String(value).trim();
  if (cid.startsWith('ipfs://')) cid = cid.slice('ipfs://'.length);
  const ipfsMatch = cid.match(/\/ipfs\/([^/?#]+)/i);
  if (ipfsMatch) cid = ipfsMatch[1];
  cid = cid.split(/[?#]/)[0].replace(/^\/+|\/+$/g, '');
  if (!/^[a-zA-Z0-9]+$/.test(cid)) return null;
  return cid;
}

function localModelPath(cid) {
  if (!/^[a-zA-Z0-9]+$/.test(cid)) throw new Error('Invalid IPFS CID');
  return path.join(MODELS_DIR, `${cid}.gguf`);
}

async function isOllamaOnline() {
  try {
    const response = await axios.get(`${OLLAMA_URL}/api/tags`, { timeout: 4000 });
    return { online: true, models: response.data?.models || [] };
  } catch (err) {
    return { online: false, models: [], error: err.message };
  }
}

async function listOllamaModels() {
  const status = await isOllamaOnline();
  if (!status.online) throw new Error('OLLAMA_OFFLINE');
  return status.models.map((model) => model.name);
}

async function hasOllamaModel(name) {
  const models = await listOllamaModels();
  const lower = name.toLowerCase();
  return models.some((model) => {
    const normalized = model.toLowerCase();
    return normalized === lower || normalized === `${lower}:latest`;
  });
}

async function readMagic(filePath) {
  const handle = await fsp.open(filePath, 'r');
  try {
    const buffer = Buffer.alloc(4);
    await handle.read(buffer, 0, 4, 0);
    return buffer.toString('ascii');
  } finally {
    await handle.close();
  }
}

async function ensureModelsDir() {
  await fsp.mkdir(MODELS_DIR, { recursive: true });
}

async function downloadModelFromIpfs(cid) {
  await ensureModelsDir();
  const destination = localModelPath(cid);
  const temp = `${destination}.part`;
  const url = `${IPFS_GATEWAY}/${cid}`;

  console.log(`Downloading model ${cid} from IPFS...`);
  const response = await axios.get(url, {
    responseType: 'stream',
    timeout: 0,
    maxBodyLength: Infinity,
    maxContentLength: Infinity,
    headers: { Accept: 'application/octet-stream' }
  });

  const contentLength = Number(response.headers['content-length'] || 0);
  if (contentLength && contentLength > MAX_MODEL_BYTES) {
    response.data.destroy();
    const error = new Error(`Model is too large to cache (${Math.round(contentLength / 1024 / 1024)} MB).`);
    error.code = 'MODEL_TOO_LARGE';
    throw error;
  }

  let received = 0;
  await new Promise((resolve, reject) => {
    const writer = fs.createWriteStream(temp);
    response.data.on('data', (chunk) => {
      received += chunk.length;
      if (received > MAX_MODEL_BYTES) {
        response.data.destroy(new Error('MODEL_TOO_LARGE'));
        writer.destroy();
      }
    });
    response.data.on('error', reject);
    writer.on('error', reject);
    writer.on('finish', resolve);
    response.data.pipe(writer);
  }).catch(async (err) => {
    await fsp.rm(temp, { force: true });
    const error = new Error(err.message === 'MODEL_TOO_LARGE'
      ? 'Model is too large to cache.'
      : `Could not download model from IPFS: ${err.message}`);
    error.code = err.message === 'MODEL_TOO_LARGE' ? 'MODEL_TOO_LARGE' : 'MODEL_DOWNLOAD_FAILED';
    throw error;
  });

  await fsp.rename(temp, destination);
  return destination;
}

async function ensureLocalModelFile(cid) {
  const destination = localModelPath(cid);
  try {
    await fsp.access(destination, fs.constants.R_OK);
    return destination;
  } catch {
    return downloadModelFromIpfs(cid);
  }
}

/**
 * Ollama needs a path without spaces on some platforms. Hard-linking the file
 * into the OS temp directory is free on the same drive and avoids copying.
 */
async function prepareOllamaSource(filePath, modelName) {
  const tempDir = path.join(os.tmpdir(), 'metamodels-ollama');
  await fsp.mkdir(tempDir, { recursive: true });
  const target = path.join(tempDir, `${modelName}.gguf`);

  try {
    await fsp.access(target, fs.constants.R_OK);
    return target;
  } catch {
    // continue
  }

  try {
    await fsp.link(filePath, target);
  } catch {
    await fsp.copyFile(filePath, target);
  }
  return target;
}

async function createOllamaModel(modelName, filePath) {
  const source = await prepareOllamaSource(filePath, modelName);
  const modelfile = path.join(os.tmpdir(), 'metamodels-ollama', `${modelName}.Modelfile`);
  await fsp.writeFile(modelfile, `FROM ${source.split(path.sep).join('/')}\n`, 'utf8');

  console.log(`Registering ${modelName} with Ollama from ${source}...`);
  try {
    await execFileAsync(OLLAMA_BIN, ['create', modelName, '-f', modelfile], {
      timeout: CREATE_TIMEOUT_MS,
      windowsHide: true,
      maxBuffer: 10 * 1024 * 1024
    });
  } catch (err) {
    const detail = String(err.stderr || err.stdout || err.message || '').trim();
    const error = new Error(`Ollama could not register this model. ${detail || 'Is Ollama installed and running?'}`);
    error.code = 'OLLAMA_CREATE_FAILED';
    throw error;
  }
  return modelName;
}

/**
 * Returns the Ollama model name for a listing, downloading and registering the
 * model on first use. Only GGUF files can be run by Ollama.
 */
async function ensureModelForListing(listing) {
  const status = await isOllamaOnline();
  if (!status.online) {
    const error = new Error('The inference server (Ollama) is not running. Start Ollama and try again.');
    error.code = 'OLLAMA_OFFLINE';
    throw error;
  }

  const modelName = modelNameForListing(listing.id);
  if (await hasOllamaModel(modelName)) return modelName;

  const cid = normalizeCid(listing.model_card_url);
  if (!cid) {
    const error = new Error('This listing has no IPFS model file attached, so it cannot be run in the playground.');
    error.code = 'MODEL_NOT_RUNNABLE';
    throw error;
  }

  const filePath = await ensureLocalModelFile(cid);
  const magic = await readMagic(filePath);
  if (magic !== 'GGUF') {
    const error = new Error('This listing is not a GGUF model file. Ollama can only run GGUF models.');
    error.code = 'MODEL_NOT_RUNNABLE';
    throw error;
  }

  return createOllamaModel(modelName, filePath);
}

async function chat({ model, messages, options = {} }) {
  const response = await axios.post(`${OLLAMA_URL}/api/chat`, {
    model,
    messages,
    stream: false,
    options: {
      temperature: 0.7,
      num_predict: MAX_TOKENS,
      ...options
    }
  }, { timeout: CHAT_TIMEOUT_MS });

  const data = response.data || {};
  return {
    response: data.message?.content || data.response || '',
    model: data.model || model,
    evalCount: data.eval_count ?? null,
    totalMs: data.total_duration ? Math.round(data.total_duration / 1e6) : null
  };
}

module.exports = {
  modelNameForListing,
  normalizeCid,
  localModelPath,
  isOllamaOnline,
  listOllamaModels,
  hasOllamaModel,
  ensureModelForListing,
  chat
};
