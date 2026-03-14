var fs = require('fs').promises;
var path = require('path');
var { execFile } = require('child_process');

/**
 * FACE SERVICE (Local Python - FREE)
 *
 * Uses InsightFace + inswapper running locally.
 * Pipeline: Face Detect/Align → Cartoonify → Face Swap
 */

function getPythonCandidates() {
  var configured = process.env.PYTHON_PATH;
  var projectRoot = path.join(__dirname, '..');

  var localVenvCandidates = [];
  if (process.platform === 'win32') {
    localVenvCandidates = [
      path.join(projectRoot, '.venv', 'Scripts', 'python.exe'),
      path.join(projectRoot, 'venv', 'Scripts', 'python.exe')
    ];
  } else {
    localVenvCandidates = [
      path.join(projectRoot, '.venv', 'bin', 'python'),
      path.join(projectRoot, 'venv', 'bin', 'python')
    ];
  }

  if (configured && configured.trim()) {
    return [{ command: configured.trim(), preArgs: [] }].concat(
      localVenvCandidates.map(function (pythonPath) {
        return { command: pythonPath, preArgs: [] };
      })
    );
  }

  if (process.platform === 'win32') {
    return localVenvCandidates.map(function (pythonPath) {
      return { command: pythonPath, preArgs: [] };
    }).concat([
      { command: 'py', preArgs: ['-3'] },
      { command: 'python', preArgs: [] }
    ]);
  }

  return localVenvCandidates.map(function (pythonPath) {
    return { command: pythonPath, preArgs: [] };
  }).concat([
    { command: 'python3', preArgs: [] },
    { command: 'python', preArgs: [] }
  ]);
}

function runPythonScript(scriptPath, scriptArgs, options, callback) {
  var candidates = getPythonCandidates();

  function tryCandidate(index) {
    var candidate = candidates[index];
    var args = candidate.preArgs.concat([scriptPath]).concat(scriptArgs);

    console.log('   Python candidate:', candidate.command, candidate.preArgs.join(' '));

    execFile(
      candidate.command,
      args,
      {
        maxBuffer: options.maxBuffer || 50 * 1024 * 1024,
        timeout: options.timeout || 300000,
        cwd: path.join(__dirname, '..'),
        env: process.env
      },
      function (error, stdout, stderr) {
        if (error && index < candidates.length - 1) {
          var combinedErrorText = [
            error.message || '',
            stdout || '',
            stderr || ''
          ].join('\n');

          var canFallback =
            error.code === 'ENOENT' ||
            error.code === 'EPERM' ||
            error.code === 'EACCES' ||
            /modulenotfounderror/i.test(combinedErrorText) ||
            /no module named/i.test(combinedErrorText) ||
            /not installed/i.test(combinedErrorText);

          if (canFallback) {
            tryCandidate(index + 1);
            return;
          }
        }

        callback(error, stdout, stderr);
      }
    );
  }

  tryCandidate(0);
}


// ============================================
// Helper: Delay
// ============================================
function delay(ms, message) {
  if (message) {
    console.log('   ' + message);
  }
  return new Promise(function (resolve) {
    setTimeout(resolve, ms);
  });
}

// ============================================
// Helper: Extract JSON from output
// ============================================
function extractJSON(text) {
  var raw = (text || '').trim();
  if (!raw) {
    return null;
  }

  // Try direct parse first.
  try {
    return JSON.parse(raw);
  } catch (e) {
    // Continue to line-by-line fallback.
  }

  // Try to find a JSON object in the output.
  var lines = raw.split('\n');

  // Search from the end (JSON is usually the last line).
  for (var i = lines.length - 1; i >= 0; i--) {
    var line = lines[i].trim();
    if (line.startsWith('{') && line.endsWith('}')) {
      try {
        return JSON.parse(line);
      } catch (e) {
        // Not valid JSON, keep looking.
      }
    }
  }

  // Fallback: try locating the last JSON-looking block.
  var jsonStart = raw.lastIndexOf('{"');
  if (jsonStart !== -1) {
    var depth = 0;
    for (var j = jsonStart; j < raw.length; j++) {
      if (raw[j] === '{') depth++;
      if (raw[j] === '}') depth--;
      if (depth === 0) {
        var jsonStr = raw.substring(jsonStart, j + 1);
        try {
          return JSON.parse(jsonStr);
        } catch (e) {
          // Not valid JSON.
        }
        break;
      }
    }
  }

  return null;
}

function parsePythonFailure(error, stdout, stderr) {
  var parsed = extractJSON(stdout);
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

  return error.message;
}

// ============================================
// STEP 1: Face Detection and Alignment
// ============================================
function detectAndAlignFace(inputPath, outputPath) {
  return new Promise(function (resolve, reject) {
    var scriptPath = path.join(__dirname, '..', 'scripts', 'face_detect_align.py');

    console.log('');
    console.log('   --- FACE DETECTION & ALIGNMENT ---');
    console.log('   Input: ' + path.basename(inputPath));
    console.log('   Output: ' + path.basename(outputPath));

    runPythonScript(
      scriptPath,
      [path.resolve(inputPath), path.resolve(outputPath)],
      { maxBuffer: 50 * 1024 * 1024, timeout: 120000 },
      function (error, stdout, stderr) {
        if (stderr) {
          var lines = stderr.trim().split('\n');
          lines.forEach(function (line) {
            if (line.trim()) console.log('   ' + line.trim());
          });
        }

        if (error) {
          reject(new Error('Face detection failed: ' + parsePythonFailure(error, stdout, stderr)));
          return;
        }

        var result = extractJSON(stdout);
        if (result && result.success) {
          console.log('   Face aligned! Score: ' + (result.detection_score || '?') +
            ', Size: ' + (result.face_width || '?') + 'x' + (result.face_height || '?'));
          resolve(result);
        } else if (result && result.error) {
          reject(new Error(result.error));
        } else {
          reject(new Error('No valid JSON from face detection'));
        }
      }
    );
  });
}

// ============================================
// STEP 2: Cartoonify (Replicate API)
// ============================================
function cartoonifyPhoto(inputPath, outputPath) {
  return new Promise(function (resolve, reject) {
    var scriptPath = path.join(__dirname, '..', 'scripts', 'cartoonify.py');



    console.log('');
    console.log('   --- CARTOON GENERATION ---');
    console.log('   Input: ' + path.basename(inputPath));
    console.log('   Output: ' + path.basename(outputPath));

    runPythonScript(
      scriptPath,
      [path.resolve(inputPath), path.resolve(outputPath)],
      { maxBuffer: 50 * 1024 * 1024, timeout: 120000 },
      function (error, stdout, stderr) {
        if (stderr) {
          var lines = stderr.trim().split('\n');
          lines.forEach(function (line) {
            if (line.trim()) console.log('   ' + line.trim());
          });
        }

        if (error) {
          reject(new Error('Cartoonify failed: ' + parsePythonFailure(error, stdout, stderr)));
          return;
        }

        var result = extractJSON(stdout);
        if (result && result.success) {
          console.log('   Cartoon generated! Provider: ' + (result.provider || '?') +
            ', Model: ' + (result.model || '?'));
          resolve(result);
        } else if (result && result.error) {
          reject(new Error(result.error));
        } else {
          reject(new Error('No valid JSON from cartoonify'));
        }
      }
    );
  });
}

// ============================================
// FULL PIPELINE: Detect → Align → Cartoonify
// ============================================
async function detectAlignAndCartoonify(inputPath, alignedOutputPath, cartoonOutputPath) {
  console.log('');
  console.log('=========================================');
  console.log('  FULL CARTOON PIPELINE');
  console.log('  Photo → Face Detect → Align → Cartoon');
  console.log('=========================================');
  console.log('');

  // Step 1: Face Detection and Alignment
  var alignResult;
  try {
    alignResult = await detectAndAlignFace(inputPath, alignedOutputPath);
    console.log('   Step 1 DONE: Face aligned');
  } catch (alignError) {
    console.warn('   Step 1 WARNING: Face alignment failed - ' + alignError.message);
    console.log('   Using original photo for cartoonification...');
    // Copy original photo as the aligned output (fallback)
    await fs.copyFile(inputPath, alignedOutputPath);
    alignResult = { success: false, error: alignError.message, fallback: true };
  }

  // Step 2: Cartoonify the aligned face
  var cartoonResult;
  try {
    cartoonResult = await cartoonifyPhoto(alignedOutputPath, cartoonOutputPath);
    console.log('   Step 2 DONE: Cartoon generated');
  } catch (cartoonError) {
    console.warn('   Step 2 WARNING: Cartoonify failed - ' + cartoonError.message);
    // Use aligned face (or original) as fallback
    await fs.copyFile(alignedOutputPath, cartoonOutputPath);
    cartoonResult = { success: false, error: cartoonError.message, fallback: true };
  }

  return {
    alignment: alignResult,
    cartoon: cartoonResult,
    alignedPath: alignedOutputPath,
    cartoonPath: cartoonOutputPath,
    faceMode: cartoonResult && cartoonResult.success ? 'cartoon' : 'original'
  };
}

// ============================================
// Run Python face swap on single page
// ============================================
function runPythonSwap(childPhotoPath, illustrationPath, outputPath) {
  return new Promise(function (resolve, reject) {
    var scriptPath = path.join(__dirname, '..', 'scripts', 'face_swap.py');

    console.log('   Running Python face swap...');

    runPythonScript(
      scriptPath,
      [path.resolve(childPhotoPath), path.resolve(illustrationPath), path.resolve(outputPath)],
      { maxBuffer: 50 * 1024 * 1024, timeout: 300000 },
      function (error, stdout, stderr) {
        // Print Python progress (stderr has progress messages).
        if (stderr) {
          var lines = stderr.trim().split('\n');
          lines.forEach(function (line) {
            if (line.trim()) {
              console.log('   ' + line.trim());
            }
          });
        }

        if (error) {
          reject(new Error('Python failed: ' + parsePythonFailure(error, stdout, stderr)));
          return;
        }

        var result = extractJSON(stdout);

        if (result) {
          resolve(result);
        } else {
          reject(new Error('No valid JSON found in Python output'));
        }
      }
    );
  });
}

// ============================================
// Run Python batch swap (all pages at once)
// ============================================
function runPythonBatchSwap(childPhotoPath, illustrationPaths, outputDir) {
  return new Promise(async function (resolve, reject) {
    var scriptPath = path.join(__dirname, '..', 'scripts', 'face_swap.py');

    // Save illustration paths to a temp JSON file.
    var listFilePath = path.join(outputDir, 'illustrations-list.json');
    await fs.writeFile(listFilePath, JSON.stringify(illustrationPaths));

    console.log('   Running Python batch face swap...');
    console.log('   Cost: FREE (running locally)');
    console.log('');

    runPythonScript(
      scriptPath,
      [path.resolve(childPhotoPath), path.resolve(listFilePath), path.resolve(outputDir)],
      { maxBuffer: 50 * 1024 * 1024, timeout: 600000 },
      function (error, stdout, stderr) {
        // Print Python progress.
        if (stderr) {
          var lines = stderr.trim().split('\n');
          lines.forEach(function (line) {
            if (line.trim()) {
              console.log('   ' + line.trim());
            }
          });
        }

        if (error) {
          reject(new Error('Python batch failed: ' + parsePythonFailure(error, stdout, stderr)));
          return;
        }

        var result = extractJSON(stdout);

        if (result) {
          resolve(result);
        } else {
          reject(new Error('No valid JSON found in batch output'));
        }
      }
    );
  });
}

// ============================================
// Swap face on single illustration
// ============================================
async function swapFaceOnIllustration(illustrationPath, childPhotoPath, outputPath, pageNumber) {
  console.log('Swapping face on page ' + pageNumber + '...');

  try {
    var result = await runPythonSwap(childPhotoPath, illustrationPath, outputPath);

    if (result.success) {
      console.log('   Page ' + pageNumber + ' face swapped');
      return {
        success: true,
        page: pageNumber,
        outputPath: outputPath
      };
    }

    console.log('   Page ' + pageNumber + ': ' + result.error);
    await fs.copyFile(illustrationPath, outputPath);
    return {
      success: false,
      page: pageNumber,
      error: result.error,
      outputPath: outputPath
    };

  } catch (error) {
    console.error('   Page ' + pageNumber + ' error:', error.message);
    await fs.copyFile(illustrationPath, outputPath);
    return {
      success: false,
      page: pageNumber,
      error: error.message,
      outputPath: outputPath
    };
  }
}

// ============================================
// Process ALL pages (uses batch mode)
// ============================================
async function processAllPages(illustrations, childPhotoPath, outputDir) {
  console.log('');
  console.log('-----------------------------------------');
  console.log('FACE SWAP (InsightFace - Local - FREE)');
  console.log('Processing ' + illustrations.length + ' pages');
  console.log('-----------------------------------------');
  console.log('');

  try {
    var result = await runPythonBatchSwap(
      childPhotoPath,
      illustrations,
      outputDir
    );

    if (result.success) {
      console.log('');
      console.log('-----------------------------------------');
      console.log('RESULTS: ' + result.successCount + '/' + result.totalPages + ' pages swapped');
      console.log('-----------------------------------------');
      console.log('');

      var outputPaths = [];
      for (var i = 0; i < illustrations.length; i++) {
        outputPaths.push(
          path.join(outputDir, 'swapped-' + (i + 1) + '.png')
        );
      }

      return {
        results: result.results,
        successCount: result.successCount,
        failCount: result.failCount,
        totalPages: result.totalPages,
        outputPaths: outputPaths
      };
    }

    throw new Error(result.error || 'Batch processing failed');

  } catch (error) {
    console.error('Batch error:', error.message);
    console.log('Falling back to single-page mode...');

    var results = [];
    var successCount = 0;
    var failCount = 0;
    var outputPaths = [];

    for (var i = 0; i < illustrations.length; i++) {
      var pageNumber = i + 1;
      var outputPath = path.join(outputDir, 'swapped-' + pageNumber + '.png');

      var pageResult = await swapFaceOnIllustration(
        illustrations[i],
        childPhotoPath,
        outputPath,
        pageNumber
      );

      results.push(pageResult);
      outputPaths.push(outputPath);

      if (pageResult.success) {
        successCount++;
      } else {
        failCount++;
      }

      // Keep a tiny delay between requests in fallback mode.
      await delay(300);
    }

    return {
      results: results,
      successCount: successCount,
      failCount: failCount,
      totalPages: illustrations.length,
      outputPaths: outputPaths
    };
  }
}

// ============================================
// Run Python DUAL batch swap (2 faces, all pages)
// ============================================
function runPythonDualBatchSwap(photo1Path, photo2Path, illustrationPaths, outputDir) {
  return new Promise(async function (resolve, reject) {
    var scriptPath = path.join(__dirname, '..', 'scripts', 'face_swap.py');

    var listFilePath = path.join(outputDir, 'illustrations-list.json');
    await fs.writeFile(listFilePath, JSON.stringify(illustrationPaths));

    console.log('   Running Python DUAL batch face swap...');
    console.log('   Character 1: ' + path.basename(photo1Path));
    console.log('   Character 2: ' + path.basename(photo2Path));
    console.log('   Cost: FREE (running locally)');
    console.log('');

    runPythonScript(
      scriptPath,
      ['--dual', path.resolve(photo1Path), path.resolve(photo2Path), path.resolve(listFilePath), path.resolve(outputDir)],
      { maxBuffer: 50 * 1024 * 1024, timeout: 600000 },
      function (error, stdout, stderr) {
        if (stderr) {
          var lines = stderr.trim().split('\n');
          lines.forEach(function (line) {
            if (line.trim()) console.log('   ' + line.trim());
          });
        }

        if (error) {
          reject(new Error('Python dual batch failed: ' + parsePythonFailure(error, stdout, stderr)));
          return;
        }

        var result = extractJSON(stdout);
        if (result) {
          resolve(result);
        } else {
          reject(new Error('No valid JSON from dual batch'));
        }
      }
    );
  });
}

// ============================================
// Process ALL pages with DUAL face swap
// ============================================
async function processAllPagesDual(illustrations, photo1Path, photo2Path, outputDir) {
  console.log('');
  console.log('-----------------------------------------');
  console.log('DUAL FACE SWAP (InsightFace - Local - FREE)');
  console.log('Processing ' + illustrations.length + ' pages with 2 characters');
  console.log('-----------------------------------------');
  console.log('');

  try {
    var result = await runPythonDualBatchSwap(
      photo1Path,
      photo2Path,
      illustrations,
      outputDir
    );

    if (result.success) {
      console.log('');
      console.log('-----------------------------------------');
      console.log('RESULTS: ' + result.successCount + '/' + result.totalPages + ' pages swapped');
      console.log('-----------------------------------------');
      console.log('');

      var outputPaths = [];
      for (var i = 0; i < illustrations.length; i++) {
        outputPaths.push(path.join(outputDir, 'swapped-' + (i + 1) + '.png'));
      }

      return {
        results: result.results,
        successCount: result.successCount,
        failCount: result.failCount,
        totalPages: result.totalPages,
        outputPaths: outputPaths
      };
    }

    throw new Error(result.error || 'Dual batch processing failed');

  } catch (error) {
    console.error('Dual batch error:', error.message);
    throw error;
  }
}

// ============================================
// Process ALL pages with MULTI face swap (N characters)
// ============================================
async function processAllPagesMulti(illustrations, photoPaths, outputDir) {
  console.log('');
  console.log('-----------------------------------------');
  console.log('MULTI FACE SWAP (InsightFace - Local - FREE)');
  console.log('Processing ' + illustrations.length + ' pages with ' + photoPaths.length + ' characters');
  console.log('-----------------------------------------');
  console.log('');

  try {
    // Save illustration paths to a temp JSON file.
    var listFilePath = path.join(outputDir, 'illustrations-list.json');
    await fs.writeFile(listFilePath, JSON.stringify(illustrations));

    // Save photo paths to a temp JSON file.
    var photosListPath = path.join(outputDir, 'photos-list.json');
    await fs.writeFile(photosListPath, JSON.stringify(photoPaths));

    var scriptPath = path.join(__dirname, '..', 'scripts', 'face_swap.py');

    return new Promise(function (resolve, reject) {
      runPythonScript(
        scriptPath,
        ['--multi', path.resolve(photosListPath), path.resolve(listFilePath), path.resolve(outputDir)],
        { maxBuffer: 50 * 1024 * 1024, timeout: 600000 },
        async function (error, stdout, stderr) {
          if (stderr) {
            var lines = stderr.trim().split('\n');
            lines.forEach(function (line) {
              if (line.trim()) console.log('   ' + line.trim());
            });
          }

          if (error) {
            reject(new Error('Python multi batch failed: ' + parsePythonFailure(error, stdout, stderr)));
            return;
          }

          var result = extractJSON(stdout);
          if (result && result.success) {
            console.log('');
            console.log('-----------------------------------------');
            console.log('RESULTS: ' + result.successCount + '/' + result.totalPages + ' pages swapped');
            console.log('-----------------------------------------');
            console.log('');

            var outputPaths = [];
            for (var i = 0; i < illustrations.length; i++) {
              outputPaths.push(path.join(outputDir, 'swapped-' + (i + 1) + '.png'));
            }

            resolve({
              results: result.results,
              successCount: result.successCount,
              failCount: result.failCount,
              totalPages: result.totalPages,
              outputPaths: outputPaths
            });
          } else {
            reject(new Error((result && result.error) || 'No valid JSON from multi batch'));
          }
        }
      );
    });
  } catch (error) {
    console.error('Multi batch error:', error.message);
    throw error;
  }
}

module.exports = {
  detectAndAlignFace: detectAndAlignFace,
  cartoonifyPhoto: cartoonifyPhoto,
  detectAlignAndCartoonify: detectAlignAndCartoonify,
  swapFaceOnIllustration: swapFaceOnIllustration,
  processAllPages: processAllPages,
  processAllPagesDual: processAllPagesDual,
  processAllPagesMulti: processAllPagesMulti
};
