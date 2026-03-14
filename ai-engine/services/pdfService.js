const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs').promises;
const { PDFDocument, rgb, StandardFonts } = require('pdf-lib');

/**
 * PDF SERVICE
 *
 * Handles:
 * 1. Converting PDF pages to images (using Python + PyMuPDF)
 * 2. Cropping left illustrations from pages
 * 3. Rebuilding PDF with personalized illustrations
 */

function resolveStorageDir(configuredDir, fallbackRelativeDir) {
  var baseDir = path.join(__dirname, '..');
  var target = configuredDir || fallbackRelativeDir;
  return path.isAbsolute(target) ? target : path.resolve(baseDir, target);
}

function getPythonCandidates() {
  var configured = process.env.PYTHON_PATH;
  if (configured && configured.trim()) {
    return [{ command: configured.trim(), preArgs: [] }];
  }

  if (process.platform === 'win32') {
    return [
      { command: 'py', preArgs: ['-3'] },
      { command: 'python', preArgs: [] }
    ];
  }

  return [
    { command: 'python3', preArgs: [] },
    { command: 'python', preArgs: [] }
  ];
}

function extractJsonFromText(text) {
  var value = (text || '').trim();
  if (!value) {
    return null;
  }

  try {
    return JSON.parse(value);
  } catch (e) {
    // Continue and try line-based extraction.
  }

  var lines = value.split(/\r?\n/);
  for (var i = lines.length - 1; i >= 0; i--) {
    var line = lines[i].trim();
    if (line.startsWith('{') && line.endsWith('}')) {
      try {
        return JSON.parse(line);
      } catch (err) {
        // Keep searching.
      }
    }
  }

  return null;
}

function runPythonScript(scriptPath, scriptArgs, callback) {
  var candidates = getPythonCandidates();

  function tryCandidate(index) {
    var candidate = candidates[index];
    var args = candidate.preArgs.concat([scriptPath]).concat(scriptArgs);

    execFile(
      candidate.command,
      args,
      { maxBuffer: 50 * 1024 * 1024, cwd: path.join(__dirname, '..') },
      function (error, stdout, stderr) {
        if (error && error.code === 'ENOENT' && index < candidates.length - 1) {
          tryCandidate(index + 1);
          return;
        }

        callback(error, stdout, stderr);
      }
    );
  }

  tryCandidate(0);
}

function parsePythonError(stdout, stderr, fallbackMessage) {
  var parsed = extractJsonFromText(stdout);
  if (parsed && parsed.error) {
    return parsed.error;
  }

  var stderrText = (stderr || '').trim();
  if (stderrText) {
    return stderrText;
  }

  var stdoutText = (stdout || '').trim();
  if (stdoutText) {
    return stdoutText;
  }

  return fallbackMessage;
}

function normalizeTemplatePages(pages) {
  if (!Array.isArray(pages)) {
    return [];
  }

  return pages.map(function (page, index) {
    return {
      image: page && page.image ? String(page.image) : 'page' + (index + 1) + '.png',
      text: page && page.text ? String(page.text) : ''
    };
  });
}

async function loadTemplateJsonFallback(templateDir, templateId) {
  var templateJsonPath = path.join(templateDir, 'template.json');

  try {
    var raw = await fs.readFile(templateJsonPath, 'utf-8');
    var parsed = JSON.parse(raw);
    return {
      id: parsed.id || templateId,
      title: parsed.title || 'Personalized Storybook',
      description: parsed.description || '',
      cover: parsed.cover && typeof parsed.cover === 'string' ? parsed.cover : 'cover.png',
      pages: normalizeTemplatePages(parsed.pages)
    };
  } catch (error) {
    return {
      id: templateId,
      title: 'Personalized Storybook',
      description: '',
      cover: 'cover.png',
      pages: []
    };
  }
}

function fitRect(sourceWidth, sourceHeight, targetX, targetY, targetWidth, targetHeight) {
  if (!sourceWidth || !sourceHeight) {
    return {
      x: targetX,
      y: targetY,
      width: targetWidth,
      height: targetHeight
    };
  }

  var scale = Math.min(targetWidth / sourceWidth, targetHeight / sourceHeight);
  var drawWidth = sourceWidth * scale;
  var drawHeight = sourceHeight * scale;

  return {
    x: targetX + (targetWidth - drawWidth) / 2,
    y: targetY + (targetHeight - drawHeight) / 2,
    width: drawWidth,
    height: drawHeight
  };
}

async function embedImageFromPath(pdfDoc, imagePath) {
  var bytes = await fs.readFile(imagePath);
  var ext = path.extname(imagePath).toLowerCase();

  if (ext === '.jpg' || ext === '.jpeg') {
    return pdfDoc.embedJpg(bytes);
  }

  if (ext === '.png') {
    return pdfDoc.embedPng(bytes);
  }

  try {
    return await pdfDoc.embedPng(bytes);
  } catch (pngError) {
    return pdfDoc.embedJpg(bytes);
  }
}

function wrapTextLines(text, font, fontSize, maxWidth) {
  var words = String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);

  if (!words.length) {
    return [];
  }

  var lines = [];
  var current = words[0];

  for (var i = 1; i < words.length; i++) {
    var next = current + ' ' + words[i];
    var width = font.widthOfTextAtSize(next, fontSize);
    if (width <= maxWidth) {
      current = next;
    } else {
      lines.push(current);
      current = words[i];
    }
  }

  lines.push(current);
  return lines;
}

async function buildImageOnlyFallbackPdf(personalizedIllustrations, absoluteOutputPath) {
  var fallbackPdf = await PDFDocument.create();

  for (var i = 0; i < personalizedIllustrations.length; i++) {
    var imagePath = personalizedIllustrations[i];
    var image = await embedImageFromPath(fallbackPdf, imagePath);
    var dims = image.scale(1);
    var page = fallbackPdf.addPage([dims.width, dims.height]);
    page.drawImage(image, {
      x: 0,
      y: 0,
      width: dims.width,
      height: dims.height
    });
  }

  var bytes = await fallbackPdf.save();
  await fs.writeFile(absoluteOutputPath, bytes);
  console.log('Personalized PDF created (image-only fallback): ' + absoluteOutputPath);
}

async function buildStorybookFallbackPdf(templateDir, templateId, personalizedIllustrations, absoluteOutputPath, coverIllustration) {
  var templateData = await loadTemplateJsonFallback(templateDir, templateId);
  var pdfDoc = await PDFDocument.create();
  var titleFont = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  var bodyFont = await pdfDoc.embedFont(StandardFonts.TimesRoman);
  var uiFont = await pdfDoc.embedFont(StandardFonts.Helvetica);

  var pageWidth = 1600;
  var pageHeight = 1000;
  var margin = 70;
  var gutter = 30;

  // Cover page
  var coverPage = pdfDoc.addPage([pageWidth, pageHeight]);
  coverPage.drawRectangle({
    x: 0,
    y: 0,
    width: pageWidth,
    height: pageHeight,
    color: rgb(0.96, 0.93, 0.86)
  });

  var coverImagePath = coverIllustration || path.join(templateDir, templateData.cover || 'cover.png');
  var hasCoverImage = false;
  try {
    await fs.access(coverImagePath);
    hasCoverImage = true;
  } catch (error) {
    hasCoverImage = false;
  }

  if (hasCoverImage) {
    var coverImage = await embedImageFromPath(pdfDoc, coverImagePath);
    var coverRect = fitRect(coverImage.width, coverImage.height, 220, 230, 1160, 640);
    coverPage.drawImage(coverImage, coverRect);
  }

  var title = templateData.title || 'Personalized Storybook';
  var titleSize = 66;
  var titleWidth = titleFont.widthOfTextAtSize(title, titleSize);
  coverPage.drawText(title, {
    x: Math.max((pageWidth - titleWidth) / 2, margin),
    y: 120,
    size: titleSize,
    font: titleFont,
    color: rgb(0.27, 0.18, 0.1)
  });

  var subtitle = 'A Magical Story';
  var subtitleSize = 28;
  var subtitleWidth = bodyFont.widthOfTextAtSize(subtitle, subtitleSize);
  coverPage.drawText(subtitle, {
    x: (pageWidth - subtitleWidth) / 2,
    y: 72,
    size: subtitleSize,
    font: bodyFont,
    color: rgb(0.45, 0.34, 0.2)
  });

  for (var i = 0; i < personalizedIllustrations.length; i++) {
    var spreadPage = pdfDoc.addPage([pageWidth, pageHeight]);

    spreadPage.drawRectangle({
      x: 0,
      y: 0,
      width: pageWidth,
      height: pageHeight,
      color: rgb(0.95, 0.94, 0.9)
    });

    var panelHeight = pageHeight - margin * 2;
    var leftPanelWidth = Math.round((pageWidth - margin * 2 - gutter) * 0.52);
    var rightPanelX = margin + leftPanelWidth + gutter;
    var rightPanelWidth = pageWidth - rightPanelX - margin;

    spreadPage.drawRectangle({
      x: margin,
      y: margin,
      width: leftPanelWidth,
      height: panelHeight,
      color: rgb(1, 1, 1),
      borderColor: rgb(0.84, 0.8, 0.72),
      borderWidth: 1
    });

    spreadPage.drawRectangle({
      x: rightPanelX,
      y: margin,
      width: rightPanelWidth,
      height: panelHeight,
      color: rgb(0.99, 0.98, 0.95),
      borderColor: rgb(0.84, 0.8, 0.72),
      borderWidth: 1
    });

    var personalizedImage = await embedImageFromPath(pdfDoc, personalizedIllustrations[i]);
    var imageBox = fitRect(
      personalizedImage.width,
      personalizedImage.height,
      margin + 24,
      margin + 24,
      leftPanelWidth - 48,
      panelHeight - 48
    );
    spreadPage.drawImage(personalizedImage, imageBox);

    var pageHeader = 'Page ' + (i + 1);
    var pageHeaderSize = 28;
    var pageHeaderWidth = uiFont.widthOfTextAtSize(pageHeader, pageHeaderSize);
    spreadPage.drawText(pageHeader, {
      x: rightPanelX + (rightPanelWidth - pageHeaderWidth) / 2,
      y: pageHeight - margin - 54,
      size: pageHeaderSize,
      font: uiFont,
      color: rgb(0.55, 0.5, 0.42)
    });

    var storyText = '';
    if (templateData.pages[i] && templateData.pages[i].text) {
      storyText = templateData.pages[i].text;
    } else if (templateData.description) {
      storyText = templateData.description;
    }

    if (!storyText) {
      storyText = 'A magical memory with your loved ones.';
    }

    var storyFontSize = 34;
    var storyLineHeight = 48;
    var storyLines = wrapTextLines(storyText, bodyFont, storyFontSize, rightPanelWidth - 100);
    var storyBlockHeight = storyLines.length * storyLineHeight;
    var textStartY = margin + Math.max((panelHeight - storyBlockHeight) / 2, 80) + storyBlockHeight;

    for (var l = 0; l < storyLines.length; l++) {
      spreadPage.drawText(storyLines[l], {
        x: rightPanelX + 50,
        y: textStartY - l * storyLineHeight,
        size: storyFontSize,
        font: bodyFont,
        color: rgb(0.18, 0.18, 0.18)
      });
    }
  }

  var outputBytes = await pdfDoc.save();
  await fs.writeFile(absoluteOutputPath, outputBytes);
  console.log('Personalized PDF created (storybook fallback): ' + absoluteOutputPath);
}

// ============================================
// STEP 1: Convert PDF to images using Python
// ============================================
function extractPagesFromPDF(pdfPath, outputDir) {
  return new Promise(function (resolve, reject) {
    var scriptPath = path.join(__dirname, '..', 'scripts', 'pdf_to_images.py');
    var absolutePdfPath = path.resolve(pdfPath);
    var absoluteOutputDir = path.resolve(outputDir);

    console.log('Extracting pages from PDF...');

    runPythonScript(scriptPath, [absolutePdfPath, absoluteOutputDir], function (error, stdout, stderr) {
      if (error) {
        var detail = parsePythonError(stdout, stderr, error.message);
        console.error('PDF extraction error:', detail);
        reject(new Error('Failed to extract PDF pages: ' + detail));
        return;
      }

      if (stderr && stderr.trim()) {
        console.log('   ' + stderr.trim());
      }

      var result = extractJsonFromText(stdout);
      if (!result) {
        console.error('Failed to parse Python output:', stdout);
        reject(new Error('Failed to parse PDF extraction result'));
        return;
      }

      if (result.error) {
        reject(new Error(result.error));
        return;
      }

      console.log('Extracted ' + result.totalPages + ' pages from PDF');
      resolve(result);
    });
  });
}

// ============================================
// STEP 2: Process template (admin upload)
// ============================================
async function processTemplate(pdfPath, templateId) {
  var templateRoot = resolveStorageDir(process.env.TEMPLATE_DIR, './server/templates');
  var templateDir = path.join(templateRoot, templateId);
  var absolutePdfPath = path.resolve(pdfPath);

  // Create template directory
  await fs.mkdir(templateDir, { recursive: true });

  // Copy original PDF (we need this later for rebuilding)
  var originalPdfPath = path.join(templateDir, 'original.pdf');
  await fs.copyFile(absolutePdfPath, originalPdfPath);

  // Extract pages and illustrations using Python
  var result = await extractPagesFromPDF(absolutePdfPath, templateDir);

  // Save metadata
  var metadata = {
    templateId: templateId,
    name: 'Untitled Template',
    pageCount: result.totalPages,
    pages: result.pages,
    illustrations: result.illustrations,
    pageWidth: result.pageWidth,
    pageHeight: result.pageHeight,
    illustrationWidth: result.illustrationWidth,
    dpi: result.dpi,
    createdAt: new Date().toISOString()
  };

  var metadataPath = path.join(templateDir, 'metadata.json');
  await fs.writeFile(metadataPath, JSON.stringify(metadata, null, 2));

  console.log('Template processed and saved');
  console.log('   Template ID:', templateId);
  console.log('   Pages:', result.totalPages);

  return metadata;
}

// ============================================
// STEP 3: Rebuild PDF with personalized images
// ============================================
async function rebuildPDF(templateId, personalizedIllustrations, outputPath, options) {
  console.log('Rebuilding PDF with personalized illustrations...');

  var templateRoot = resolveStorageDir(process.env.TEMPLATE_DIR, './server/templates');
  var templateDir = path.join(templateRoot, templateId);
  var originalPdfPath = path.join(templateDir, 'original.pdf');
  var absoluteOutputPath = path.resolve(outputPath);
  var opts = options || {};
  var coverIllustration = opts.coverIllustration ? path.resolve(opts.coverIllustration) : null;

  if (coverIllustration) {
    try {
      await fs.access(coverIllustration);
    } catch (_coverAccessError) {
      coverIllustration = null;
    }
  }

  if (!Array.isArray(personalizedIllustrations) || personalizedIllustrations.length === 0) {
    throw new Error('No illustrations were provided for PDF generation');
  }

  var hasOriginalPdf = true;
  try {
    await fs.access(originalPdfPath);
  } catch (error) {
    hasOriginalPdf = false;
  }

  // Fallback mode for templates that do not have original.pdf.
  if (!hasOriginalPdf) {
    try {
      await buildStorybookFallbackPdf(
        templateDir,
        templateId,
        personalizedIllustrations,
        absoluteOutputPath,
        coverIllustration
      );
      return absoluteOutputPath;
    } catch (fallbackError) {
      console.warn('Storybook fallback failed, using image-only fallback:', fallbackError.message);
      var fallbackImages = personalizedIllustrations.slice();
      if (coverIllustration) {
        fallbackImages.unshift(coverIllustration);
      }
      await buildImageOnlyFallbackPdf(fallbackImages, absoluteOutputPath);
      return absoluteOutputPath;
    }
  }

  // Read the original PDF
  var pdfBytes = await fs.readFile(originalPdfPath);
  var pdfDoc = await PDFDocument.load(pdfBytes);
  var pages = pdfDoc.getPages();

  var illustrationsForPdf = personalizedIllustrations.slice();
  if (coverIllustration) {
    illustrationsForPdf.unshift(coverIllustration);
  }

  // For each page, replace the left illustration
  for (var i = 0; i < pages.length && i < illustrationsForPdf.length; i++) {
    var page = pages[i];
    var pageSize = page.getSize();
    var leftWidth = pageSize.width / 2; // Left 50% is illustration

    // Read the personalized illustration
    var illustrationBytes = await fs.readFile(illustrationsForPdf[i]);

    // Determine image type
    var illustrationPath = illustrationsForPdf[i];
    var pngImage;

    if (illustrationPath.endsWith('.jpg') || illustrationPath.endsWith('.jpeg')) {
      pngImage = await pdfDoc.embedJpg(illustrationBytes);
    } else {
      pngImage = await pdfDoc.embedPng(illustrationBytes);
    }

    // Cover the old left illustration with white rectangle
    page.drawRectangle({
      x: 0,
      y: 0,
      width: leftWidth,
      height: pageSize.height,
      color: rgb(1, 1, 1)
    });

    // Draw the new personalized illustration
    page.drawImage(pngImage, {
      x: 0,
      y: 0,
      width: leftWidth,
      height: pageSize.height
    });

    console.log('   Page ' + (i + 1) + ' illustration replaced');
  }

  // Save the modified PDF
  var modifiedPdfBytes = await pdfDoc.save();
  await fs.writeFile(absoluteOutputPath, modifiedPdfBytes);

  console.log('Personalized PDF created: ' + absoluteOutputPath);
  return absoluteOutputPath;
}

// Export all functions
module.exports = {
  extractPagesFromPDF: extractPagesFromPDF,
  processTemplate: processTemplate,
  rebuildPDF: rebuildPDF
};
