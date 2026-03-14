require('dotenv').config();
var express = require('express');
var cors = require('cors');
var multer = require('multer');
var path = require('path');
var fs = require('fs');
var fsPromises = require('fs').promises;
var { v4: uuidv4 } = require('uuid');

// Our services
var pdfService = require('./services/pdfService');
var faceService = require('./services/faceService');
var templateService = require('./services/templateService');

// Create Express app
var app = express();

function resolveDataDir(configValue, fallbackRelativePath) {
  var target = configValue || fallbackRelativePath;
  return path.isAbsolute(target) ? target : path.resolve(__dirname, target);
}

var uploadRootDir = resolveDataDir(process.env.UPLOAD_DIR, './server/uploads');
var templateRootDir = resolveDataDir(process.env.TEMPLATE_DIR, './server/templates');
var outputRootDir = resolveDataDir(process.env.OUTPUT_DIR, './server/output');

// Serve UI (MUST be before express.static so charset header is sent correctly)
app.get('/', function (req, res) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.sendFile(require('path').join(__dirname, 'test.html'));
});

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.static(__dirname, {
  setHeaders: function (res, path) {
    if (path.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
    }
  }
}));

// Serve data directory (cover images etc.)
app.use('/data', express.static(require('path').join(__dirname, 'data')));

// Create directories if they don't exist
var dirs = [uploadRootDir, templateRootDir, outputRootDir];
dirs.forEach(function (dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

// Configure file upload
var storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadRootDir);
  },
  filename: function (req, file, cb) {
    var uniqueName = Date.now() + '-' + file.originalname;
    cb(null, uniqueName);
  }
});

var upload = multer({ storage: storage });

// Store jobs in memory (simple approach for now)
var jobs = {};
var identityStates = {};

function getIdentityDir(identityId) {
  return path.join(uploadRootDir, 'identities', identityId);
}

function getIdentityStatePath(identityId) {
  return path.join(getIdentityDir(identityId), 'state.json');
}

function getJobPageUrl(jobId, pageNumber) {
  return '/api/jobs/' + jobId + '/page/' + pageNumber;
}

function getCartoonUrl(identityId, fileName) {
  return '/api/identities/' + identityId + '/cartoon/' + fileName;
}

async function saveIdentityState(identityId) {
  var state = identityStates[identityId];
  if (!state) {
    return;
  }
  var statePath = getIdentityStatePath(identityId);
  await fsPromises.writeFile(statePath, JSON.stringify(state, null, 2), 'utf-8');
}

async function loadIdentityState(identityId) {
  if (identityStates[identityId]) {
    return identityStates[identityId];
  }

  var statePath = getIdentityStatePath(identityId);
  if (!fs.existsSync(statePath)) {
    return null;
  }

  try {
    var state = JSON.parse(await fsPromises.readFile(statePath, 'utf-8'));
    identityStates[identityId] = state;
    return state;
  } catch (error) {
    return null;
  }
}

async function getIdentityStateOrThrow(identityId) {
  var state = await loadIdentityState(identityId);
  if (!state) {
    throw new Error('Identity not found: ' + identityId);
  }
  return state;
}

function getTemplateTextPages(template) {
  if (!template || !Array.isArray(template.pages)) {
    return [];
  }

  return template.pages.map(function (page) {
    return page && page.text ? String(page.text) : '';
  });
}

function buildStoryPagePayload(jobId, storyOutputPaths, textPages, coverOutputPath) {
  var pages = [];
  if (coverOutputPath) {
    pages.push({
      page: 'cover',
      kind: 'cover',
      label: 'Cover',
      imageUrl: getJobPageUrl(jobId, 'cover'),
      text: ''
    });
  }

  for (var i = 0; i < storyOutputPaths.length; i++) {
    pages.push({
      page: i + 1,
      kind: 'story',
      label: 'Page ' + (i + 1),
      imageUrl: getJobPageUrl(jobId, i + 1),
      text: textPages[i] || ''
    });
  }
  return pages;
}

// ============================================
// ENDPOINT 1: Health Check
// ============================================
// Health check (JSON)
app.get('/health', function (req, res) {
  res.json({
    message: 'Personalized Storybook Server is running!',
    status: 'OK',
    version: '1.0.0'
  });
});



// ============================================
// ENDPOINT: Story Templates (filesystem-backed)
// ============================================
function normalizeStoryTemplate(template) {
  return {
    id: template.id,
    title: template.title,
    description: template.description || 'A personalized story made just for your family.',
    theme: template.theme || 'Family Story',
    badge: template.badge || 'New',
    badgeClass: template.badgeClass || '',
    characters: Number(template.characters) || 2,
    characterRoles: template.characterRoles || [],
    cover: template.cover,
    pages: Array.isArray(template.pages) ? template.pages : []
  };
}

app.get('/templates', async function (req, res) {
  try {
    var templates = await templateService.listTemplates(templateRootDir);
    res.json(templates);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/template/:id', async function (req, res) {
  try {
    var template = await templateService.getTemplateById(templateRootDir, req.params.id);
    if (!template) {
      return res.status(404).json({ error: 'Template not found' });
    }

    res.json(template);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/story-templates', async function (req, res) {
  try {
    var templateList = await templateService.listTemplates(templateRootDir);
    var templates = [];

    for (var i = 0; i < templateList.length; i++) {
      var fullTemplate = await templateService.getTemplateById(templateRootDir, templateList[i].id);
      if (fullTemplate) {
        templates.push(normalizeStoryTemplate(fullTemplate));
      }
    }

    res.json({ templates: templates });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Serve template assets (cover + pages)
app.use('/templates', express.static(templateRootDir));

// Serve cartoon preview images generated per identity.
app.get('/api/identities/:identityId/cartoon/:fileName', async function (req, res) {
  try {
    var identityId = req.params.identityId;
    var fileName = path.basename(req.params.fileName);
    var cartoonPath = path.join(getIdentityDir(identityId), 'cartoon', fileName);

    if (!fs.existsSync(cartoonPath)) {
      return res.status(404).json({ error: 'Cartoon image not found' });
    }

    res.sendFile(path.resolve(cartoonPath));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ============================================
// ENDPOINT 2: Upload Template PDF (Admin)
// ============================================
app.post('/api/templates/upload', upload.single('template'), async function (req, res) {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No PDF file uploaded' });
    }

    var templateId = uuidv4();
    var templateName = req.body.name || 'Untitled Template';
    var pdfPath = req.file.path;

    console.log('');
    console.log('--- TEMPLATE UPLOAD ---');
    console.log('Name:', templateName);
    console.log('File:', req.file.filename);
    console.log('ID:', templateId);

    // Process the template (extract pages + illustrations)
    var metadata = await pdfService.processTemplate(pdfPath, templateId);
    metadata.name = templateName;

    // Update metadata with name
    var metadataPath = path.join(
      templateRootDir,
      templateId,
      'metadata.json'
    );
    await fsPromises.writeFile(metadataPath, JSON.stringify(metadata, null, 2));

    // Clean up uploaded file
    await fsPromises.unlink(pdfPath);

    console.log('--- Template ready! ---');

    res.json({
      message: 'Template uploaded and processed successfully!',
      templateId: templateId,
      name: templateName,
      pageCount: metadata.pageCount
    });

  } catch (error) {
    console.error('Template upload error:', error);
    res.status(500).json({ error: error.message });
  }
});

// ============================================
// ENDPOINT 3: List All Templates
// ============================================
app.get('/api/templates', async function (req, res) {
  try {
    var templates = await templateService.listTemplates(templateRootDir);
    res.json(templates);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ============================================
// ENDPOINT 4: Upload MULTIPLE Photos (1 to 4 characters)
// ============================================
app.post('/api/upload-faces', upload.fields([
  { name: 'photo1', maxCount: 1 },
  { name: 'photo2', maxCount: 1 },
  { name: 'photo3', maxCount: 1 },
  { name: 'photo4', maxCount: 1 }
]), async function (req, res) {
  try {
    if (!req.files || Object.keys(req.files).length === 0) {
      return res.status(400).json({ error: 'Please upload at least one photo' });
    }

    var identityId = uuidv4();
    var identityDir = getIdentityDir(identityId);
    await fsPromises.mkdir(identityDir, { recursive: true });

    var photos = {};
    var names = {
      name1: req.body.name1 || '',
      name2: req.body.name2 || '',
      name3: req.body.name3 || '',
      name4: req.body.name4 || '',
      childName: req.body.childName || ''
    };

    var photoCount = 0;
    for (var i = 1; i <= 4; i++) {
      var fieldName = 'photo' + i;
      if (req.files[fieldName]) {
        photoCount++;
        var file = req.files[fieldName][0];
        var fileName = 'photo' + i + path.extname(file.originalname).toLowerCase();
        var filePath = path.join(identityDir, fileName);
        await fsPromises.rename(file.path, filePath);
        
        photos['photo' + i + 'Path'] = filePath;
        photos['photo' + i + 'Name'] = fileName;
      }
    }

    if (!names.childName) {
      var nameList = [names.name1, names.name2, names.name3, names.name4].filter(Boolean);
      names.childName = nameList.join(' & ');
    }

    var mode = photoCount > 2 ? 'multi' : (photoCount === 2 ? 'dual' : 'single');

    identityStates[identityId] = {
      identityId: identityId,
      stage: 'uploaded',
      createdAt: new Date().toISOString(),
      names: names,
      photos: photos,
      photoCount: photoCount,
      mode: mode,
      cartoon: null,
      approved: false,
      lastJobId: null
    };
    await saveIdentityState(identityId);

    console.log('--- ' + photoCount + ' photos uploaded (' + mode + ' mode) ---');
    console.log('ID:', identityId);

    res.json({
      message: photoCount + ' photo(s) uploaded successfully!',
      identityId: identityId,
      mode: mode,
      photoCount: photoCount,
      stage: 'uploaded',
      next: '/api/cartoonify'
    });

  } catch (error) {
    console.error('Upload faces error:', error);
    res.status(500).json({ error: error.message });
  }
});

// ============================================
// ENDPOINT 4C: Cartoonify uploaded faces
// ============================================
app.post('/api/cartoonify', async function (req, res) {
  try {
    var identityId = req.body.identityId;
    var allowFallback = true;
    if (req.body && Object.prototype.hasOwnProperty.call(req.body, 'allowFallback')) {
      allowFallback = !!req.body.allowFallback;
    }

    if (!identityId) {
      return res.status(400).json({ error: 'Missing identityId' });
    }

    var identityState = await getIdentityStateOrThrow(identityId);
    var photoCount = identityState.photoCount || 0;

    if (photoCount === 0) {
      return res.status(400).json({ error: 'No photos found for this identity' });
    }

    var cartoonDir = path.join(getIdentityDir(identityId), 'cartoon');
    await fsPromises.mkdir(cartoonDir, { recursive: true });

    var revision = identityState.cartoon && identityState.cartoon.revision
      ? identityState.cartoon.revision + 1
      : 1;

    console.log('');
    console.log('========================================');
    console.log('  CARTOONIFY PIPELINE (Revision ' + revision + ')');
    console.log('  Processing ' + photoCount + ' character(s)');
    console.log('========================================');

    var cartoonResults = {
      revision: revision,
      createdAt: new Date().toISOString(),
      characters: {}
    };

    var warnings = [];
    var cartoonErrors = [];

    for (var i = 1; i <= photoCount; i++) {
      var photoField = 'photo' + i + 'Path';
      var photoPath = identityState.photos[photoField];
      if (!photoPath) continue;

      var alignedName = 'aligned' + i + '-r' + revision + '.png';
      var alignedPath = path.join(cartoonDir, alignedName);
      var cartoonName = 'cartoon' + i + '-r' + revision + '.png';
      var cartoonPath = path.join(cartoonDir, cartoonName);

      console.log('--- Character ' + i + ' ---');

      try {
        await faceService.detectAndAlignFace(photoPath, alignedPath);
      } catch (alignErr) {
        console.warn('Alignment failed Character ' + i + ': ' + alignErr.message);
        await fsPromises.copyFile(photoPath, alignedPath);
      }

      var mode = 'original';
      try {
        var c = await faceService.cartoonifyPhoto(alignedPath, cartoonPath);
        if (c && c.success) {
          mode = 'cartoon';
          console.log('Cartoon generated!');
        }
      } catch (error) {
        var msg = 'Character ' + i + ' cartoonify failed: ' + error.message;
        console.warn(msg);
        cartoonErrors.push(msg);
        if (allowFallback) {
          await fsPromises.copyFile(alignedPath, cartoonPath);
          warnings.push(msg + ' (using aligned photo)');
        }
      }

      cartoonResults.characters['char' + i] = {
        photoPath: photoPath,
        alignedPath: alignedPath,
        cartoonPath: cartoonPath,
        cartoonName: cartoonName,
        cartoonUrl: getCartoonUrl(identityId, cartoonName),
        mode: mode
      };
    }

    // Compatibility fields
    if (cartoonResults.characters.char1) {
      cartoonResults.cartoon1Url = cartoonResults.characters.char1.cartoonUrl;
      cartoonResults.cartoon1Path = cartoonResults.characters.char1.cartoonPath;
    }
    if (cartoonResults.characters.char2) {
      cartoonResults.cartoon2Url = cartoonResults.characters.char2.cartoonUrl;
      cartoonResults.cartoon2Path = cartoonResults.characters.char2.cartoonPath;
    }

    identityState.stage = 'cartoon_ready';
    identityState.approved = false;
    identityState.cartoon = cartoonResults;
    await saveIdentityState(identityId);

    res.json({
      message: 'Cartoon preview ready',
      identityId: identityId,
      stage: identityState.stage,
      revision: revision,
      warnings: warnings,
      cartoon1: cartoonResults.cartoon1Url,
      cartoon2: cartoonResults.cartoon2Url,
      characters: cartoonResults.characters
    });
  } catch (error) {
    console.error('Cartoonify error:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// ============================================
// ENDPOINT 4D: Approve cartoon and start face swap
// ============================================
app.post('/api/approve-cartoon', async function (req, res) {
  try {
    var identityId = req.body.identityId;
    var templateId = req.body.templateId;
    var childName = req.body.childName || '';

    if (!identityId || !templateId) {
      return res.status(400).json({ error: 'Missing identityId or templateId' });
    }

    var identityState = await getIdentityStateOrThrow(identityId);
    if (!identityState.cartoon || !identityState.cartoon.characters || Object.keys(identityState.cartoon.characters).length === 0) {
      return res.status(400).json({ error: 'Cartoon preview is not ready' });
    }

    var jobId = uuidv4();
    jobs[jobId] = {
      jobId: jobId,
      status: 'processing',
      stage: 'face_swap',
      message: 'Starting face swap...',
      progress: 5,
      identityId: identityId,
      templateId: templateId,
      childName: childName || identityState.names.childName || '',
      createdAt: new Date().toISOString(),
      result: null
    };

    identityState.stage = 'approved';
    identityState.approved = true;
    identityState.lastJobId = jobId;
    if (childName) {
      identityState.names.childName = childName;
    }
    await saveIdentityState(identityId);

    res.json({
      message: 'Cartoon approved. Face swap started.',
      jobId: jobId,
      stage: 'face_swap',
      status: 'processing'
    });

    processApprovedFlowJob(jobId);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ============================================
// ENDPOINT 4E: Get template page images (preview)
// ============================================
app.get('/api/templates/:id/pages', async function (req, res) {
  try {
    var templateData = await templateService.getTemplateForProcessing(templateRootDir, req.params.id);
    if (!templateData || !Array.isArray(templateData.illustrations) || templateData.illustrations.length === 0) {
      return res.status(404).json({ error: 'Template not found' });
    }

    var pages = [];

    if (templateData.coverIllustration) {
      pages.push({
        page: 'cover',
        kind: 'cover',
        url: '/api/templates/' + req.params.id + '/page/cover'
      });
    }

    for (var i = 0; i < templateData.illustrations.length; i++) {
      pages.push({
        page: i + 1,
        kind: 'story',
        url: '/api/templates/' + req.params.id + '/page/' + (i + 1)
      });
    }

    res.json({
      templateId: req.params.id,
      name: templateData.name,
      pageCount: pages.length,
      pages: pages
    });

  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Serve individual page images
app.get('/api/templates/:id/page/:pageNum', async function (req, res) {
  try {
    var templateData = await templateService.getTemplateForProcessing(templateRootDir, req.params.id);
    if (!templateData || !Array.isArray(templateData.illustrations) || templateData.illustrations.length === 0) {
      return res.status(404).json({ error: 'Template not found' });
    }

    if (req.params.pageNum === 'cover') {
      if (!templateData.coverIllustration) {
        return res.status(404).json({ error: 'Cover page not found' });
      }

      if (!fs.existsSync(templateData.coverIllustration)) {
        return res.status(404).json({ error: 'Cover image not found' });
      }

      return res.sendFile(path.resolve(templateData.coverIllustration));
    }

    var pageIdx = parseInt(req.params.pageNum, 10) - 1;

    if (pageIdx < 0 || pageIdx >= templateData.illustrations.length) {
      return res.status(404).json({ error: 'Page not found' });
    }

    var imgPath = templateData.illustrations[pageIdx];
    if (fs.existsSync(imgPath)) {
      res.sendFile(path.resolve(imgPath));
    } else {
      res.status(404).json({ error: 'Page image not found' });
    }

  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

function getFinalOutputPaths(illustrations, outputDir, swapResult) {
  var finalPaths = (swapResult && swapResult.outputPaths) ? swapResult.outputPaths.slice() : [];
  if (finalPaths.length === 0) {
    for (var i = 0; i < illustrations.length; i++) {
      finalPaths.push(path.join(outputDir, 'swapped-' + (i + 1) + '.png'));
    }
  }
  return finalPaths;
}

async function processApprovedFlowJob(jobId) {
  var job = jobs[jobId];
  if (!job) {
    return;
  }

  try {
    job.message = 'Loading template...';
    job.progress = 10;

    var templateData = await templateService.getTemplateForProcessing(templateRootDir, job.templateId);
    if (!templateData || !Array.isArray(templateData.illustrations) || templateData.illustrations.length === 0) {
      throw new Error('Template not found');
    }

    var templateDetail = await templateService.getTemplateById(templateRootDir, job.templateId);
    var textPages = getTemplateTextPages(templateDetail);

    job.message = 'Preparing cartoon characters...';
    job.progress = 18;

    var identityState = await getIdentityStateOrThrow(job.identityId);
    var photoPaths = [];
    var photoCount = identityState.photoCount || 0;

    for (var i = 1; i <= photoCount; i++) {
      var photo = identityState.cartoon && identityState.cartoon.characters && identityState.cartoon.characters['char' + i]
        ? identityState.cartoon.characters['char' + i].cartoonPath
        : identityState.photos['photo' + i + 'Path'];
      
      if (photo) photoPaths.push(photo);
    }

    if (photoPaths.length === 0) {
      throw new Error('Approved cartoon sources are missing');
    }

    var outputDir = path.join(outputRootDir, jobId);
    await fsPromises.mkdir(outputDir, { recursive: true });

    job.message = 'Swapping faces into story pages...';
    job.progress = 28;

    var illustrations = templateData.illustrations;
    var hasCoverIllustration = !!templateData.coverIllustration;
    var swapInputIllustrations = hasCoverIllustration
      ? [templateData.coverIllustration].concat(illustrations)
      : illustrations.slice();

    if (hasCoverIllustration) {
      job.message = 'Swapping faces into cover and story pages...';
    }

    var swapResult = await faceService.processAllPagesMulti(
      swapInputIllustrations,
      photoPaths,
      outputDir
    );

    var successCount = swapResult.successCount || 0;
    var failCount = swapResult.failCount || 0;
    var totalPages = swapResult.totalPages || swapInputIllustrations.length;
    var swappedPaths = getFinalOutputPaths(swapInputIllustrations, outputDir, swapResult);
    var coverOutputPath = hasCoverIllustration ? swappedPaths[0] : null;
    var storyOutputPaths = hasCoverIllustration ? swappedPaths.slice(1) : swappedPaths;
    var pages = buildStoryPagePayload(jobId, storyOutputPaths, textPages, coverOutputPath);

    job.stage = 'story_ready';
    job.status = 'awaiting_pdf';
    job.message = 'Story pages ready. Generate final PDF.';
    job.progress = 90;
    job.result = {
      outputDir: outputDir,
      outputPaths: storyOutputPaths,
      storyOutputPaths: storyOutputPaths,
      allOutputPaths: swappedPaths,
      coverOutputPath: coverOutputPath,
      pages: pages,
      successCount: successCount,
      failCount: failCount,
      totalPages: storyOutputPaths.length,
      swappedAssetCount: totalPages,
      bookPageCount: pages.length,
      pdfPath: null,
      downloadUrl: null
    };

    identityState.stage = 'story_ready';
    identityState.lastJobId = jobId;
    await saveIdentityState(job.identityId);
  } catch (error) {
    console.error('Ã¢ÂÅ’ Approved flow job failed:', error);
    job.status = 'failed';
    job.stage = 'failed';
    job.message = 'Error: ' + error.message;
  }
}

async function finalizeApprovedFlowJob(jobId) {
  var job = jobs[jobId];
  if (!job) {
    throw new Error('Job not found');
  }

  if (job.status === 'completed') {
    return job;
  }

  if (job.status !== 'awaiting_pdf') {
    throw new Error('Job is not ready for PDF generation');
  }

  var storyOutputPaths = job.result && Array.isArray(job.result.storyOutputPaths)
    ? job.result.storyOutputPaths
    : (job.result && Array.isArray(job.result.outputPaths) ? job.result.outputPaths : []);

  if (!storyOutputPaths || storyOutputPaths.length === 0) {
    throw new Error('No generated pages were found for this job');
  }

  job.status = 'processing';
  job.stage = 'pdf';
  job.message = 'Generating final PDF...';
  job.progress = 95;

  var outputPdfPath = path.join(job.result.outputDir, 'personalized-book.pdf');
  await pdfService.rebuildPDF(
    job.templateId,
    storyOutputPaths,
    outputPdfPath,
    {
      coverIllustration: job.result.coverOutputPath || null
    }
  );

  job.status = 'completed';
  job.stage = 'completed';
  job.message = 'Book personalized successfully!';
  job.progress = 100;
  job.result.pdfPath = outputPdfPath;
  job.result.downloadUrl = '/api/jobs/' + jobId + '/download';

  try {
    var identityState = await getIdentityStateOrThrow(job.identityId);
    identityState.stage = 'completed';
    identityState.lastJobId = jobId;
    await saveIdentityState(job.identityId);
  } catch (_stateError) {
    // Non-fatal: job is already completed.
  }

  return job;
}

// ============================================
// ENDPOINT 5: Generate Personalized Book
// ============================================
app.post('/api/generate-book', async function (req, res) {
  try {
    var existingJobId = req.body.jobId;
    if (existingJobId) {
      var stagedJob = jobs[existingJobId];
      if (!stagedJob) {
        return res.status(404).json({ error: 'Job not found' });
      }

      if (stagedJob.status === 'failed') {
        return res.status(400).json({
          error: stagedJob.message || 'Job failed',
          status: stagedJob.status,
          stage: stagedJob.stage || 'failed'
        });
      }

      if (stagedJob.status === 'processing') {
        return res.status(202).json({
          message: stagedJob.message || 'Still processing face swap...',
          jobId: stagedJob.jobId,
          status: stagedJob.status,
          stage: stagedJob.stage || 'face_swap'
        });
      }

      if (stagedJob.status === 'awaiting_pdf') {
        await finalizeApprovedFlowJob(existingJobId);
      }

      var doneJob = jobs[existingJobId];
      return res.json({
        message: doneJob.status === 'completed' ? 'Book generation complete' : doneJob.message,
        jobId: doneJob.jobId,
        status: doneJob.status,
        stage: doneJob.stage,
        pages: doneJob.result && doneJob.result.pages ? doneJob.result.pages : [],
        pdfPath: doneJob.result ? doneJob.result.pdfPath : null,
        downloadUrl: doneJob.result && doneJob.result.downloadUrl
          ? doneJob.result.downloadUrl
          : '/api/jobs/' + doneJob.jobId + '/download',
        result: doneJob.result || null
      });
    }

    // Backward-compatible full flow (single call).
    var templateId = req.body.templateId;
    var identityId = req.body.identityId;
    var childName = req.body.childName || '';

    if (!templateId) {
      return res.status(400).json({ error: 'Missing templateId' });
    }
    if (!identityId) {
      return res.status(400).json({ error: 'Missing identityId' });
    }

    var jobId = uuidv4();
    jobs[jobId] = {
      jobId: jobId,
      status: 'processing',
      stage: 'legacy_full_flow',
      message: 'Starting personalization...',
      progress: 0,
      createdAt: new Date().toISOString()
    };

    res.json({
      message: 'Personalization started!',
      jobId: jobId,
      status: 'processing',
      stage: 'legacy_full_flow',
      estimatedTime: '2-4 minutes'
    });

    processBook(jobId, templateId, identityId, childName);

  } catch (error) {
    console.error('âŒ Generate book error:', error);
    res.status(500).json({ error: error.message });
  }
});
// ============================================
// Background Processing Function
// ============================================
async function processBook(jobId, templateId, identityId, childName) {
  try {
    // Ã¢â€â‚¬Ã¢â€â‚¬ Step 1: Load template metadata Ã¢â€â‚¬Ã¢â€â‚¬
    jobs[jobId].message = 'Loading template...';
    jobs[jobId].progress = 5;

    var templateData = await templateService.getTemplateForProcessing(templateRootDir, templateId);
    if (!templateData || !Array.isArray(templateData.illustrations) || templateData.illustrations.length === 0) {
      throw new Error('Template not found');
    }
    var templateDetail = await templateService.getTemplateById(templateRootDir, templateId);
    var textPages = getTemplateTextPages(templateDetail);

    console.log('Ã°Å¸â€œÅ¡ Template loaded:', templateData.name);
    console.log('Ã°Å¸â€œâ€ž Pages:', templateData.pageCount);

    // Ã¢â€â‚¬Ã¢â€â‚¬ Step 2: Find photos Ã¢â€â‚¬Ã¢â€â‚¬
    jobs[jobId].message = 'Loading photos...';
    jobs[jobId].progress = 8;

    var identityDir = getIdentityDir(identityId);
    var identityFiles = await fsPromises.readdir(identityDir);

    // Check if dual mode
    var isDual = false;
    var modeFilePath = path.join(identityDir, 'mode.json');
    if (fs.existsSync(modeFilePath)) {
      var modeData = JSON.parse(await fsPromises.readFile(modeFilePath, 'utf-8'));
      isDual = modeData.mode === 'dual';
    }

    // Ã¢â€â‚¬Ã¢â€â‚¬ Step 3: Create output directory Ã¢â€â‚¬Ã¢â€â‚¬
    var outputDir = path.join(outputRootDir, jobId);
    await fsPromises.mkdir(outputDir, { recursive: true });

    var illustrations = templateData.illustrations;
    var hasCoverIllustration = !!templateData.coverIllustration;
    var swapInputIllustrations = hasCoverIllustration
      ? [templateData.coverIllustration].concat(illustrations)
      : illustrations.slice();
    var swapResult;

    if (isDual) {
      // Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â
      // DUAL CHARACTER MODE
      // Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â
      var modeInfo = JSON.parse(await fsPromises.readFile(modeFilePath, 'utf-8'));
      var photo1Path = path.join(identityDir, modeInfo.photo1);
      var photo2Path = path.join(identityDir, modeInfo.photo2);

      console.log('Ã°Å¸â€œÂ¸Ã°Å¸â€œÂ¸ DUAL CHARACTER MODE');
      console.log('Character 1:', modeInfo.photo1);
      console.log('Character 2:', modeInfo.photo2);

      // -- Step 3A: Face Detection & Alignment --
      jobs[jobId].message = 'Detecting and aligning faces...';
      jobs[jobId].progress = 10;

      var aligned1Path = path.join(outputDir, 'aligned1.png');
      var aligned2Path = path.join(outputDir, 'aligned2.png');

      try {
        console.log('Aligning Character 1 face...');
        await faceService.detectAndAlignFace(photo1Path, aligned1Path);
        console.log('Character 1 face aligned!');
      } catch (err) {
        console.log('Alignment failed for photo1, using original:', err.message);
        await fsPromises.copyFile(photo1Path, aligned1Path);
      }

      try {
        console.log('Aligning Character 2 face...');
        await faceService.detectAndAlignFace(photo2Path, aligned2Path);
        console.log('Character 2 face aligned!');
      } catch (err) {
        console.log('Alignment failed for photo2, using original:', err.message);
        await fsPromises.copyFile(photo2Path, aligned2Path);
      }

      // -- Step 3B: Cartoonify aligned faces --
      jobs[jobId].message = 'Cartoonifying Character 1...';
      jobs[jobId].progress = 15;

      var cartoon1Path = path.join(outputDir, 'cartoon1.png');
      var cartoon2Path = path.join(outputDir, 'cartoon2.png');

      try {
        console.log('Cartoonifying aligned Character 1...');
        var cartoonResult1 = await faceService.cartoonifyPhoto(aligned1Path, cartoon1Path);
        console.log('Character 1 cartoonified! Provider:', cartoonResult1.provider || 'replicate');
      } catch (err) {
        console.log('Cartoonify failed for photo1, using aligned photo:', err.message);
        await fsPromises.copyFile(aligned1Path, cartoon1Path);
      }

      jobs[jobId].message = 'Cartoonifying Character 2...';
      jobs[jobId].progress = 22;

      try {
        console.log('Cartoonifying aligned Character 2...');
        var cartoonResult2 = await faceService.cartoonifyPhoto(aligned2Path, cartoon2Path);
        console.log('Character 2 cartoonified! Provider:', cartoonResult2.provider || 'replicate');
      } catch (err) {
        console.log('Cartoonify failed for photo2, using aligned photo:', err.message);
        await fsPromises.copyFile(aligned2Path, cartoon2Path);
      }

      // -- Step 4: Dual face swap on all pages --
      jobs[jobId].message = 'Swapping both faces on illustrations...';
      jobs[jobId].progress = 30;

      // Use cartoon photos for face swap (better results)
      var swapSource1 = fs.existsSync(cartoon1Path) ? cartoon1Path : photo1Path;
      var swapSource2 = fs.existsSync(cartoon2Path) ? cartoon2Path : photo2Path;

      swapResult = await faceService.processAllPagesDual(
        swapInputIllustrations,
        swapSource1,
        swapSource2,
        outputDir
      );

    } else {
      // Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â
      // SINGLE CHARACTER MODE (original)
      // Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â
      var photoFile = identityFiles.find(function (f) {
        return f.startsWith('photo');
      });

      if (!photoFile) {
        throw new Error('Child photo not found');
      }

      var childPhotoPath = path.join(identityDir, photoFile);
      console.log('Ã°Å¸â€œÂ¸ Single character mode');
      console.log('Ã°Å¸â€œÂ¸ Child photo found:', photoFile);

      // Ã¢â€â‚¬Ã¢â€â‚¬ Step 4: Face swap on all pages Ã¢â€â‚¬Ã¢â€â‚¬
      jobs[jobId].message = 'Swapping faces on illustrations...';
      jobs[jobId].progress = 15;

      var swapResults = [];
      for (var i = 0; i < swapInputIllustrations.length; i++) {
        var pageNum = i + 1;
        jobs[jobId].message = 'Processing page ' + pageNum + ' of ' + swapInputIllustrations.length + '...';
        jobs[jobId].progress = 15 + Math.round((i / swapInputIllustrations.length) * 65);

        var illustrationPath = swapInputIllustrations[i];
        var outputPath = path.join(outputDir, 'swapped-' + pageNum + '.png');

        var result = await faceService.swapFaceOnIllustration(
          illustrationPath,
          childPhotoPath,
          outputPath,
          pageNum
        );

        swapResults.push(result);

        if (i < swapInputIllustrations.length - 1) {
          await new Promise(function (resolve) { setTimeout(resolve, 2000); });
        }
      }

      var sPaths = swapResults.map(function (r) { return r.outputPath; });
      swapResult = {
        successCount: swapResults.filter(function (r) { return r.success; }).length,
        failCount: swapResults.filter(function (r) { return !r.success; }).length,
        totalPages: swapInputIllustrations.length,
        outputPaths: sPaths
      };
    }

    // Ã¢â€â‚¬Ã¢â€â‚¬ Step 5: Rebuild PDF Ã¢â€â‚¬Ã¢â€â‚¬
    jobs[jobId].message = 'Creating personalized PDF...';
    jobs[jobId].progress = 85;

    var outputPdfPath = path.join(outputDir, 'personalized-book.pdf');
    var swappedPaths = getFinalOutputPaths(swapInputIllustrations, outputDir, swapResult);
    var coverOutputPath = hasCoverIllustration ? swappedPaths[0] : null;
    var storyOutputPaths = hasCoverIllustration ? swappedPaths.slice(1) : swappedPaths;
    var pagePayload = buildStoryPagePayload(jobId, storyOutputPaths, textPages, coverOutputPath);

    await pdfService.rebuildPDF(templateId, storyOutputPaths, outputPdfPath, {
      coverIllustration: coverOutputPath
    });

    // Ã¢â€â‚¬Ã¢â€â‚¬ Step 6: Done! Ã¢â€â‚¬Ã¢â€â‚¬
    var successCount = swapResult.successCount || 0;
    var failCount = swapResult.failCount || 0;

    jobs[jobId].status = 'completed';
    jobs[jobId].stage = 'completed';
    jobs[jobId].message = 'Book personalized successfully!';
    jobs[jobId].progress = 100;
    jobs[jobId].result = {
      pdfPath: outputPdfPath,
      downloadUrl: '/api/jobs/' + jobId + '/download',
      outputPaths: storyOutputPaths,
      storyOutputPaths: storyOutputPaths,
      allOutputPaths: swappedPaths,
      coverOutputPath: coverOutputPath,
      pages: pagePayload,
      successCount: successCount,
      failCount: failCount,
      totalPages: storyOutputPaths.length,
      bookPageCount: pagePayload.length,
      swappedAssetCount: swappedPaths.length
    };

    console.log('');
    console.log('Ã¢â€¢â€Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢â€”');
    console.log('Ã¢â€¢â€˜   Ã¢Å“â€¦ PERSONALIZATION COMPLETE!            Ã¢â€¢â€˜');
    console.log('Ã¢â€¢Â Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â£');
    console.log('Ã¢â€¢â€˜   Mode: ' + (isDual ? 'DUAL' : 'SINGLE') + '                             Ã¢â€¢â€˜');
    console.log('Ã¢â€¢â€˜   Pages: ' + pagePayload.length + '                              Ã¢â€¢â€˜');
    console.log('Ã¢â€¢â€˜   Success: ' + successCount + '                            Ã¢â€¢â€˜');
    console.log('Ã¢â€¢â€˜   Failed: ' + failCount + '                             Ã¢â€¢â€˜');
    console.log('Ã¢â€¢Å¡Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â');
    console.log('');

  } catch (error) {
    console.error('Ã¢ÂÅ’ Job failed:', error);
    jobs[jobId].status = 'failed';
    jobs[jobId].message = 'Error: ' + error.message;
  }
}

// ============================================
// ENDPOINT 6: Check Job Status
// ============================================
app.get('/api/jobs/:jobId', function (req, res) {
  var job = jobs[req.params.jobId];

  if (!job) {
    return res.status(404).json({ error: 'Job not found' });
  }

  res.json(job);
});

app.get('/api/jobs/:jobId/pages', function (req, res) {
  var job = jobs[req.params.jobId];
  if (!job) {
    return res.status(404).json({ error: 'Job not found' });
  }

  if (!job.result || !Array.isArray(job.result.pages) || job.result.pages.length === 0) {
    return res.status(404).json({ error: 'Generated pages are not available yet' });
  }

  res.json({
    jobId: job.jobId,
    status: job.status,
    stage: job.stage || '',
    pages: job.result.pages
  });
});

app.get('/api/jobs/:jobId/page/:pageNum', function (req, res) {
  var job = jobs[req.params.jobId];
  if (!job) {
    return res.status(404).json({ error: 'Job not found' });
  }

  var storyOutputPaths = job.result && Array.isArray(job.result.storyOutputPaths)
    ? job.result.storyOutputPaths
    : (job.result && Array.isArray(job.result.outputPaths) ? job.result.outputPaths : []);
  var coverOutputPath = job.result && job.result.coverOutputPath ? job.result.coverOutputPath : null;

  if ((!storyOutputPaths || storyOutputPaths.length === 0) && !coverOutputPath) {
    return res.status(404).json({ error: 'Generated pages are not available yet' });
  }

  if (req.params.pageNum === 'cover') {
    if (!coverOutputPath || !fs.existsSync(coverOutputPath)) {
      return res.status(404).json({ error: 'Cover page not found' });
    }

    return res.sendFile(path.resolve(coverOutputPath));
  }

  var pageNumber = parseInt(req.params.pageNum, 10);
  if (!Number.isFinite(pageNumber) || pageNumber < 1 || pageNumber > storyOutputPaths.length) {
    return res.status(404).json({ error: 'Page not found' });
  }

  var pagePath = storyOutputPaths[pageNumber - 1];
  if (!pagePath || !fs.existsSync(pagePath)) {
    return res.status(404).json({ error: 'Page image file not found' });
  }

  res.sendFile(path.resolve(pagePath));
});

// ============================================
// ENDPOINT 7: Download Personalized PDF
// ============================================
app.get('/api/jobs/:jobId/download', function (req, res) {
  var job = jobs[req.params.jobId];

  if (!job) {
    return res.status(404).json({ error: 'Job not found' });
  }

  if (job.status !== 'completed') {
    return res.status(400).json({
      error: 'Book is not ready yet',
      status: job.status,
      message: job.message
    });
  }

  var pdfPath = job.result.pdfPath;

  if (!fs.existsSync(pdfPath)) {
    return res.status(404).json({ error: 'PDF file not found' });
  }

  res.download(pdfPath, 'personalized-storybook.pdf');
});

// ============================================
// START SERVER
// ============================================
var PORT = process.env.PORT || 5001;
async function startServer() {
  try {
    await templateService.ensureDefaultTemplates(templateRootDir);

    app.listen(PORT, function () {
      console.log('');
      console.log('==============================================');
      console.log('  Personalized Storybook Server v2.0');
      console.log('  URL: http://localhost:' + PORT);
      console.log('');
      console.log('  Endpoints:');
      console.log('  GET  /templates');
      console.log('  GET  /template/:id');
      console.log('  GET  /api/story-templates');
      console.log('  POST /api/templates/upload');
      console.log('  GET  /api/templates');
      console.log('  GET  /api/templates/:id/pages');
      console.log('  POST /api/upload-face');
      console.log('  POST /api/upload-faces');
      console.log('  POST /api/cartoonify');
      console.log('  POST /api/approve-cartoon');
      console.log('  POST /api/generate-book');
      console.log('  GET  /api/jobs/:id');
      console.log('  GET  /api/jobs/:id/pages');
      console.log('  GET  /api/jobs/:id/page/:n');
      console.log('  GET  /api/jobs/:id/page/cover');
      console.log('  GET  /api/jobs/:id/download');
      console.log('==============================================');
      console.log('');
    });
  } catch (error) {
    console.error('Failed to initialize default templates:', error);
    process.exit(1);
  }
}

startServer();

