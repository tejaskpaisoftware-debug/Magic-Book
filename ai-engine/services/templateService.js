var fs = require('fs');
var fsPromises = fs.promises;
var path = require('path');
var sharp = require('sharp');

var IMAGE_WIDTH = 1024;
var IMAGE_HEIGHT = 1024;

var DEFAULT_TEMPLATES = [
  {
    id: 'hug-that-lasts-forever',
    title: 'A Hug That Lasts Forever',
    description: 'A gentle story about comfort, love, and everyday family moments.',
    theme: 'Family Love',
    badge: 'Top Pick',
    badgeClass: 'gold',
    colors: ['#f7e8dc', '#f0c8a5'],
    pages: [
      'Every morning, they began the day with a warm hug that made everything feel safe.',
      'At the park, they laughed, played, and shared little moments of joy together.',
      'When they found a tiny bird that needed help, they cared for it with gentle hands.',
      'At bedtime, they talked about kindness, courage, and the love they shared.',
      'Under the stars, they promised that their love would stay strong forever.'
    ]
  },
  {
    id: 'day-we-found-magic',
    title: 'The Day We Found Magic',
    description: 'Two young explorers discover wonder in the small things around them.',
    theme: 'Sibling Adventure',
    badge: 'New',
    badgeClass: '',
    colors: ['#e9ecff', '#c9d6ff'],
    pages: [
      'They set out on an adventure, excited to discover something special together.',
      'Behind the flowers, they noticed a tiny glowing door hidden in the garden.',
      'Inside, they found a world filled with singing flowers and sparkling light.',
      'A friendly guide gave them a glowing flower and a lesson about kindness.',
      'As the sun set, they realized that being together was the real magic.'
    ]
  },
  {
    id: 'grandmas-secret-gift',
    title: "Grandma's Secret Gift",
    description: 'A warm memory book about traditions, stories, and timeless love.',
    theme: 'Grandparent Bond',
    badge: 'Family Favorite',
    badgeClass: 'accent',
    colors: ['#e8f6ed', '#c4e6d0'],
    pages: [
      'A cozy visit began with smiles, stories, and the smell of fresh cookies.',
      'Together they baked star-shaped treats and laughed at the flour on their noses.',
      'From an old wooden box came a treasured storybook passed down with care.',
      'The secret gift was not the book itself, but the love and memories it held.',
      'At sunset, they hugged tightly and promised to keep the stories alive forever.'
    ]
  }
];

var DEFAULT_INDEX = DEFAULT_TEMPLATES.reduce(function (acc, template, idx) {
  acc[template.id] = idx;
  return acc;
}, {});

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function createPlaceholderSvg(label, subtitle, colorA, colorB) {
  var safeLabel = escapeXml(label);
  var safeSubtitle = escapeXml(subtitle || '');

  return [
    '<svg xmlns="http://www.w3.org/2000/svg" width="' + IMAGE_WIDTH + '" height="' + IMAGE_HEIGHT + '" viewBox="0 0 ' + IMAGE_WIDTH + ' ' + IMAGE_HEIGHT + '">',
    '  <defs>',
    '    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">',
    '      <stop offset="0%" stop-color="' + colorA + '"/>',
    '      <stop offset="100%" stop-color="' + colorB + '"/>',
    '    </linearGradient>',
    '  </defs>',
    '  <rect width="100%" height="100%" fill="url(#bg)"/>',
    '  <rect x="56" y="56" width="' + (IMAGE_WIDTH - 112) + '" height="' + (IMAGE_HEIGHT - 112) + '" rx="28" fill="rgba(255,255,255,0.42)" stroke="rgba(255,255,255,0.65)" stroke-width="4"/>',
    '  <text x="50%" y="48%" text-anchor="middle" font-family="Arial, sans-serif" font-size="82" font-weight="700" fill="#2f3c42">' + safeLabel + '</text>',
    '  <text x="50%" y="58%" text-anchor="middle" font-family="Arial, sans-serif" font-size="32" fill="#3f4f57">' + safeSubtitle + '</text>',
    '</svg>'
  ].join('\n');
}

async function ensurePlaceholderImage(targetPath, label, subtitle, colorA, colorB) {
  if (fs.existsSync(targetPath)) {
    return;
  }

  var svg = createPlaceholderSvg(label, subtitle, colorA, colorB);
  await sharp(Buffer.from(svg, 'utf-8')).png().toFile(targetPath);
}

function createTemplateJson(definition) {
  return {
    id: definition.id,
    title: definition.title,
    description: definition.description,
    theme: definition.theme,
    badge: definition.badge,
    badgeClass: definition.badgeClass,
    characters: definition.characters || 2,
    pages: definition.pages.map(function (text, index) {
      return {
        image: 'page' + (index + 1) + '.png',
        text: text
      };
    })
  };
}

async function ensureSingleTemplate(templateRootDir, definition) {
  var templateDir = path.join(templateRootDir, definition.id);
  await fsPromises.mkdir(templateDir, { recursive: true });

  await ensurePlaceholderImage(
    path.join(templateDir, 'cover.png'),
    'Cover',
    definition.title,
    definition.colors[0],
    definition.colors[1]
  );

  for (var i = 1; i <= 5; i++) {
    await ensurePlaceholderImage(
      path.join(templateDir, 'page' + i + '.png'),
      'Page ' + i,
      definition.title,
      definition.colors[0],
      definition.colors[1]
    );
  }

  var templateJsonPath = path.join(templateDir, 'template.json');
  if (!fs.existsSync(templateJsonPath)) {
    var payload = createTemplateJson(definition);
    await fsPromises.writeFile(templateJsonPath, JSON.stringify(payload, null, 2), 'utf-8');
  }
}

async function ensureDefaultTemplates(templateRootDir) {
  await fsPromises.mkdir(templateRootDir, { recursive: true });

  for (var i = 0; i < DEFAULT_TEMPLATES.length; i++) {
    await ensureSingleTemplate(templateRootDir, DEFAULT_TEMPLATES[i]);
  }
}

function normalizePages(pages) {
  if (!Array.isArray(pages)) {
    return [];
  }

  return pages
    .map(function (page, index) {
      var imageName = page && page.image ? String(page.image) : 'page' + (index + 1) + '.png';
      var text = page && page.text ? String(page.text) : '';

      return {
        image: imageName,
        text: text
      };
    })
    .filter(function (page) {
      return !!page.image;
    });
}

function getCoverFileName(templateData) {
  if (templateData && templateData.cover && typeof templateData.cover === 'string') {
    return templateData.cover;
  }
  return 'cover.png';
}

function getTemplateJsonPath(templateRootDir, templateId) {
  return path.join(templateRootDir, templateId, 'template.json');
}

function buildPublicPath(templateId, fileName) {
  return '/templates/' + templateId + '/' + fileName;
}

async function readTemplateJson(templateRootDir, templateId) {
  var templateJsonPath = getTemplateJsonPath(templateRootDir, templateId);
  if (!fs.existsSync(templateJsonPath)) {
    return null;
  }

  var raw = await fsPromises.readFile(templateJsonPath, 'utf-8');
  var parsed = JSON.parse(raw);
  var normalizedPages = normalizePages(parsed.pages);

  return {
    id: parsed.id || templateId,
    title: parsed.title || templateId,
    description: parsed.description || '',
    theme: parsed.theme || '',
    badge: parsed.badge || '',
    badgeClass: parsed.badgeClass || '',
    characters: Number(parsed.characters) || 2,
    characterRoles: Array.isArray(parsed.characterRoles) ? parsed.characterRoles : [],
    cover: getCoverFileName(parsed),
    pages: normalizedPages
  };
}

async function listTemplates(templateRootDir) {
  if (!fs.existsSync(templateRootDir)) {
    return [];
  }

  var entries = await fsPromises.readdir(templateRootDir, { withFileTypes: true });
  var templates = [];

  for (var i = 0; i < entries.length; i++) {
    var entry = entries[i];
    if (!entry.isDirectory()) {
      continue;
    }

    var templateId = entry.name;

    try {
      var templateData = await readTemplateJson(templateRootDir, templateId);
      if (!templateData) {
        continue;
      }

      templates.push({
        id: templateData.id,
        title: templateData.title,
        cover: buildPublicPath(templateId, templateData.cover)
      });
    } catch (error) {
      // Skip invalid template folders.
    }
  }

  templates.sort(function (a, b) {
    var aIdx = Object.prototype.hasOwnProperty.call(DEFAULT_INDEX, a.id) ? DEFAULT_INDEX[a.id] : Number.MAX_SAFE_INTEGER;
    var bIdx = Object.prototype.hasOwnProperty.call(DEFAULT_INDEX, b.id) ? DEFAULT_INDEX[b.id] : Number.MAX_SAFE_INTEGER;
    if (aIdx !== bIdx) {
      return aIdx - bIdx;
    }
    return a.title.localeCompare(b.title);
  });

  return templates;
}

async function getTemplateById(templateRootDir, templateId) {
  var templateData = await readTemplateJson(templateRootDir, templateId);
  if (!templateData) {
    return null;
  }

  return {
    id: templateData.id,
    title: templateData.title,
    description: templateData.description,
    theme: templateData.theme,
    badge: templateData.badge,
    badgeClass: templateData.badgeClass,
    characters: templateData.characters,
    characterRoles: templateData.characterRoles,
    cover: buildPublicPath(templateId, templateData.cover),
    pages: templateData.pages.map(function (page) {
      return {
        image: page.image,
        imageUrl: buildPublicPath(templateId, page.image),
        text: page.text
      };
    })
  };
}

async function getTemplateForProcessing(templateRootDir, templateId) {
  var templateDir = path.join(templateRootDir, templateId);
  var metadataPath = path.join(templateDir, 'metadata.json');

  if (fs.existsSync(metadataPath)) {
    var metadata = JSON.parse(await fsPromises.readFile(metadataPath, 'utf-8'));
    var metadataCover = null;
    if (metadata.coverIllustration && typeof metadata.coverIllustration === 'string') {
      metadataCover = path.isAbsolute(metadata.coverIllustration)
        ? metadata.coverIllustration
        : path.join(templateDir, metadata.coverIllustration);
    } else if (metadata.cover && typeof metadata.cover === 'string') {
      metadataCover = path.isAbsolute(metadata.cover)
        ? metadata.cover
        : path.join(templateDir, metadata.cover);
    }

    if (metadataCover && !fs.existsSync(metadataCover)) {
      metadataCover = null;
    }

    return {
      templateId: metadata.templateId || templateId,
      name: metadata.name || metadata.title || templateId,
      pageCount: metadata.pageCount || (Array.isArray(metadata.illustrations) ? metadata.illustrations.length : 0),
      illustrations: Array.isArray(metadata.illustrations) ? metadata.illustrations : [],
      coverIllustration: metadataCover,
      source: 'metadata'
    };
  }

  var templateData = await readTemplateJson(templateRootDir, templateId);
  if (!templateData) {
    return null;
  }

  var illustrationPaths = templateData.pages.map(function (page) {
    return path.join(templateDir, page.image);
  });
  var coverPath = path.join(templateDir, templateData.cover || 'cover.png');

  return {
    templateId: templateData.id,
    name: templateData.title,
    pageCount: templateData.pages.length,
    illustrations: illustrationPaths,
    coverIllustration: fs.existsSync(coverPath) ? coverPath : null,
    source: 'template-json'
  };
}

module.exports = {
  ensureDefaultTemplates: ensureDefaultTemplates,
  listTemplates: listTemplates,
  getTemplateById: getTemplateById,
  getTemplateForProcessing: getTemplateForProcessing
};
