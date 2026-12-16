import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Handlebars from 'handlebars';
import { EMAIL_BRAND } from './email.constants.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATES_DIR = path.join(__dirname, 'templates');
const LAYOUT_PATH = path.join(TEMPLATES_DIR, 'layouts', 'main.hbs');

const templateCache = new Map();
let layoutTemplate = null;

function getLayoutTemplate() {
  if (layoutTemplate) return layoutTemplate;
  const source = fs.readFileSync(LAYOUT_PATH, 'utf8');
  layoutTemplate = Handlebars.compile(source);
  return layoutTemplate;
}

function getBodyTemplate(templateName) {
  if (!templateName || typeof templateName !== 'string') {
    throw new Error('Email template name is required');
  }
  const safeName = path.basename(templateName).replace(/\.hbs$/i, '');
  if (templateCache.has(safeName)) {
    return templateCache.get(safeName);
  }
  const filePath = path.join(TEMPLATES_DIR, `${safeName}.hbs`);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Email template not found: ${safeName}.hbs`);
  }
  const source = fs.readFileSync(filePath, 'utf8');
  const compiled = Handlebars.compile(source);
  templateCache.set(safeName, compiled);
  return compiled;
}

/**
 * Generates a readable plain-text fallback from rendered HTML.
 */
export function htmlToPlainText(html) {
  if (!html) return '';
  return String(html)
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, '$2 ($1)')
    .replace(/<\/(p|div|h1|h2|h3|h4|li|tr)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#x3D;/gi, '=')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Renders a Handlebars body template inside the shared main.hbs layout,
 * returning both HTML and a plain-text fallback.
 */
export function renderEmailTemplate(templateName, data = {}, { subject = '' } = {}) {
  const appUrl = (process.env.APP_URL || EMAIL_BRAND.WEBSITE_URL).replace(/\/$/, '');
  const context = {
    ...data,
    subject,
    appName: EMAIL_BRAND.APP_NAME,
    websiteUrl: appUrl,
    logoUrl: EMAIL_BRAND.LOGO_URL,
    currentYear: new Date().getFullYear(),
  };

  const bodyFn = getBodyTemplate(templateName);
  const bodyHtml = bodyFn(context);

  const layoutFn = getLayoutTemplate();
  const html = layoutFn({
    ...context,
    body: bodyHtml,
  });

  const text = htmlToPlainText(html);
  return { html, text };
}

export function clearTemplateCache() {
  templateCache.clear();
  layoutTemplate = null;
}
