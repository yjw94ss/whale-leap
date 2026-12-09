// 把 src/main.js（含 three.js）打成一个脚本，内联进 src/template.html，输出单文件 index.html。
// 用法：node build.mjs      产物：./index.html（可离线双击打开，不依赖网络和本地服务器）
import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(root, 'index.html');

const result = await build({
  entryPoints: [path.join(root, 'src/main.js')],
  bundle: true,
  format: 'iife',
  target: ['es2020'],
  minify: true,
  legalComments: 'none',
  write: false,
  logLevel: 'warning',
});
let js = result.outputFiles[0].text;
// 内联脚本里不能出现会提前结束 <script> 的片段
js = js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');

const tpl = await readFile(path.join(root, 'src/template.html'), 'utf8');
const marker = '/*__BUNDLE__*/';
if (!tpl.includes(marker)) throw new Error('模板里找不到占位符 ' + marker);
const html = tpl.replace(marker, () => js);
if (/https?:\/\/[^"'\s)]+\.(js|css|woff2?|png|jpg|mp3|ogg)/i.test(html)) {
  console.warn('警告：产物里出现了外部资源地址，请检查。');
}
await writeFile(out, html);
console.log(`index.html 已生成：${(html.length / 1024).toFixed(0)} KB`);
