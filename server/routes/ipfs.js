const express = require('express');
const router = express.Router();
const multer = require('multer');
const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { requireAuth, requireSeller } = require('../middleware/authMiddleware');

const UPLOAD_DIR = path.join(os.tmpdir(), 'metamodels-uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const MAX_UPLOAD_MB = Number.parseInt(process.env.MAX_UPLOAD_MB || '5120', 10); // 5 GB
const ALLOWED_EXTENSIONS = new Set([
  '.gguf', '.onnx', '.safetensors', '.bin', '.pt', '.pth',
  '.zip', '.tar', '.gz', '.tgz', '.7z',
  '.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg',
  '.pdf', '.md', '.txt', '.json'
]);

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024, files: 1 }
});

// POST /api/ipfs/upload
router.post('/upload', requireAuth, requireSeller, upload.single('file'), async (req, res) => {
  const tempPath = req.file?.path;
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const ext = path.extname(req.file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return res.status(400).json({
        error: `Unsupported file type "${ext || 'unknown'}". Allowed: model weights, archives, images, and documents.`
      });
    }

    const pinataApiKey = process.env.PINATA_API_KEY;
    const pinataSecretKey = process.env.PINATA_SECRET_KEY;

    if (!pinataApiKey || !pinataSecretKey) {
      return res.status(500).json({ error: 'Pinata configuration missing on server' });
    }

    // Stream the file from disk instead of buffering the whole upload in RAM.
    const formData = new FormData();
    formData.append('file', fs.createReadStream(tempPath), {
      filename: req.file.originalname
    });
    formData.append('pinataMetadata', JSON.stringify({
      name: req.file.originalname,
      keyvalues: { seller_id: req.user.id }
    }));
    formData.append('pinataOptions', JSON.stringify({ cidVersion: 0 }));

    const response = await axios.post('https://api.pinata.cloud/pinning/pinFileToIPFS', formData, {
      maxBodyLength: Infinity,
      maxContentLength: Infinity,
      timeout: 0,
      headers: {
        ...formData.getHeaders(),
        pinata_api_key: pinataApiKey,
        pinata_secret_api_key: pinataSecretKey
      }
    });

    res.json({
      success: true,
      ipfsHash: response.data.IpfsHash,
      pinSize: response.data.PinSize,
      timestamp: response.data.Timestamp
    });
  } catch (err) {
    console.error('IPFS Upload Error:', err.response ? err.response.data : err.message);

    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: `File is too large. Maximum size is ${MAX_UPLOAD_MB} MB.` });
    }

    res.status(500).json({
      error: 'Failed to upload to IPFS',
      details: err.response ? err.response.data : err.message
    });
  } finally {
    if (tempPath) {
      fsp.unlink(tempPath).catch(() => {});
    }
  }
});

module.exports = router;
