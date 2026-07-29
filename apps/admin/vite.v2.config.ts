import { existsSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import vue from '@vitejs/plugin-vue';
import AutoImport from 'unplugin-auto-import/vite';
import Components from 'unplugin-vue-components/vite';
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers';
import { defineConfig, loadEnv } from 'vite';

const workspaceRoot = fileURLToPath(new URL('../..', import.meta.url));
const v2HtmlEntry = fileURLToPath(new URL('./v2.html', import.meta.url));
const v2BuiltHtml = fileURLToPath(new URL('./dist-v2/v2.html', import.meta.url));
const v2BuiltIndex = fileURLToPath(new URL('./dist-v2/index.html', import.meta.url));
const legacyPagesWorker = fileURLToPath(new URL('./dist-v2/_worker.js', import.meta.url));
const pagesRedirects = fileURLToPath(new URL('./dist-v2/_redirects', import.meta.url));
const pagesHeaders = fileURLToPath(new URL('./dist-v2/_headers', import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, workspaceRoot, '');
  const isCloudflareWorkersBuild = process.env.V2_BUILD_TARGET === 'cloudflare-workers';
  const apiProxyTarget =
    process.env.VITE_DEV_API_PROXY_TARGET ||
    env.VITE_DEV_API_PROXY_TARGET ||
    'http://localhost:3000';
  const buildId = String(`v2-${Date.now().toString(36)}`)
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .slice(0, 96);
  const v2TableResolver = {
    type: 'component' as const,
    resolve(name: string) {
      if (name !== 'ElTable') return;
      return {
        name: 'default',
        from: '@/v2/components/V2ElTable.vue',
        sideEffects: 'element-plus/es/components/table/style/css'
      };
    }
  };

  return {
    define: {
      __V2_BUILD_ID__: JSON.stringify(buildId)
    },
    plugins: [
      {
        name: 'v2-history-entry',
        transformIndexHtml(html) {
          return html.replace(
            '<head>',
            `<head>\n    <meta name="v2-build-id" content="${buildId}" />`
          );
        },
        configureServer(server) {
          server.middlewares.use((request, _response, next) => {
            const [path, query = ''] = request.url?.split('?') ?? [];
            if (path === '/' || path === '/login' || path?.startsWith('/v2')) {
              request.url = `/v2.html${query ? `?${query}` : ''}`;
            }
            next();
          });
        },
        generateBundle(_options, bundle) {
          const html = bundle['v2.html'];
          if (html) {
            delete bundle['v2.html'];
            html.fileName = 'index.html';
            bundle['index.html'] = html;
          }
        },
        closeBundle() {
          if (existsSync(v2BuiltHtml)) {
            renameSync(v2BuiltHtml, v2BuiltIndex);
          }
          if (existsSync(legacyPagesWorker)) {
            unlinkSync(legacyPagesWorker);
          }
          if (isCloudflareWorkersBuild) {
            if (existsSync(pagesRedirects)) {
              unlinkSync(pagesRedirects);
            }
          } else {
            writeFileSync(pagesRedirects, '/* /index.html 200\n', 'utf8');
          }
          writeFileSync(
            pagesHeaders,
            [
              '/index.html',
              '  Cache-Control: no-store, max-age=0',
              '',
              '/assets/*',
              '  Cache-Control: public, max-age=31536000, immutable',
              '',
              '/*',
              '  X-Content-Type-Options: nosniff',
              '  Referrer-Policy: strict-origin-when-cross-origin',
              '  X-Frame-Options: DENY',
              ''
            ].join('\n'),
            'utf8'
          );
        }
      },
      AutoImport({
        dts: false,
        imports: ['vue', 'vue-router', 'pinia'],
        resolvers: [ElementPlusResolver({ importStyle: 'css' })]
      }),
      Components({
        dts: false,
        resolvers: [
          v2TableResolver,
          ElementPlusResolver({
            exclude: /^ElTable$/,
            importStyle: 'css'
          })
        ]
      }),
      vue()
    ],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url))
      }
    },
    server: {
      port: 5374,
      strictPort: true,
      proxy: {
        '/api': {
          target: apiProxyTarget,
          changeOrigin: true
        }
      }
    },
    preview: {
      proxy: {
        '/api': {
          target: apiProxyTarget,
          changeOrigin: true
        }
      }
    },
    build: {
      outDir: 'dist-v2',
      emptyOutDir: true,
      rollupOptions: {
        input: v2HtmlEntry
      }
    }
  };
});
