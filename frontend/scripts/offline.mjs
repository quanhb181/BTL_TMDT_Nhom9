import { build } from 'vite'
import { gzipSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { loadSnapshot } from '../../backend/src/services/snapshot.js'
import { dir } from '../../backend/src/config.js'

// Chỉ nhúng snapshot đã kiểm tra. Không đưa cấu hình key hay .env vào bản ngoại tuyến.
const { manifest, data, roadMeters, marketRoads } = loadSnapshot(dir)
const compressed = gzipSync(JSON.stringify({ manifest, data, roadMeters, marketRoads }), { level: 7 }).toString(
  'base64',
)
const result = await build({
  mode: 'offline',
  envFile: false,
  define: {
    'import.meta.env.VITE_WEMAP_KEY': '""',
    'import.meta.env.VITE_USE_MOCK': '"false"',
    'import.meta.env.VITE_API_BASE_URL': '""',
  },
  build: {
    write: false,
    cssCodeSplit: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
})
const files = (Array.isArray(result) ? result : [result]).flatMap((r) => r.output)
const css = files
  .filter((x) => x.fileName.endsWith('.css'))
  .map((x) => x.source)
  .join('')
const js = files.find((x) => x.isEntry).code.replace(/<\/script/gi, '<\\/script')
const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Hải Phòng · Bản đồ ngoại tuyến</title><style>body{margin:0}${css}</style></head>
<body><div id="root">Đang mở dữ liệu Hải Phòng…</div>
<script>
window.hpSnapshot=(async()=>{
 const decoded=atob("${compressed}");
 const bytes=new Uint8Array(decoded.length);
 for(let i=0;i<bytes.length;i++)bytes[i]=decoded.charCodeAt(i);
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
 const snapshot=await new Response(stream).json();
 snapshot.overview=snapshot.data.roads.features.filter(f=>f.properties.overview!==false);
 return snapshot
})();
</script>
<script type="module">${js}</script></body></html>`
mkdirSync('dist', { recursive: true })
writeFileSync('dist/HaiPhong_XemThu.html', html)
console.log('Đã xuất dist/HaiPhong_XemThu.html')
