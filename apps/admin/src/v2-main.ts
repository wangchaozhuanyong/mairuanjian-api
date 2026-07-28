import 'element-plus/es/components/alert/style/css.mjs';
import 'element-plus/es/components/button/style/css.mjs';
import 'element-plus/es/components/checkbox/style/css.mjs';
import 'element-plus/es/components/date-picker/style/css.mjs';
import 'element-plus/es/components/dialog/style/css.mjs';
import 'element-plus/es/components/drawer/style/css.mjs';
import 'element-plus/es/components/dropdown/style/css.mjs';
import 'element-plus/es/components/empty/style/css.mjs';
import 'element-plus/es/components/form/style/css.mjs';
import 'element-plus/es/components/icon/style/css.mjs';
import 'element-plus/es/components/input/style/css.mjs';
import 'element-plus/es/components/input-number/style/css.mjs';
import 'element-plus/es/components/loading/style/css.mjs';
import 'element-plus/es/components/message/style/css.mjs';
import 'element-plus/es/components/message-box/style/css.mjs';
import 'element-plus/es/components/pagination/style/css.mjs';
import 'element-plus/es/components/popover/style/css.mjs';
import 'element-plus/es/components/radio/style/css.mjs';
import 'element-plus/es/components/select/style/css.mjs';
import 'element-plus/es/components/skeleton/style/css.mjs';
import 'element-plus/es/components/switch/style/css.mjs';
import 'element-plus/es/components/tabs/style/css.mjs';
import 'element-plus/es/components/table/style/css.mjs';
import 'element-plus/es/components/tag/style/css.mjs';
import 'element-plus/es/components/tooltip/style/css.mjs';
import './v2/styles/base.css';
import { initializeV2Theme } from './v2/theme';

initializeV2Theme();

async function bootstrapV2() {
  try {
    const [
      { createApp },
      { createPinia },
      { default: V2App },
      {
        elementPlusPlugin,
        preloadElementPlusComponents,
        V2_LOGIN_COMPONENTS,
        V2_WORKSPACE_COMPONENTS
      },
      { setAppRuntimeError, shouldIgnoreRuntimeError },
      { v2PaginationLabel },
      { v2Router }
    ] = await Promise.all([
      import('vue'),
      import('pinia'),
      import('./V2App.vue'),
      import('./plugins/element-plus'),
      import('./runtime/appRuntimeError'),
      import('./v2/directives/paginationLabel'),
      import('./v2-router')
    ]);
    const app = createApp(V2App);
    const pinia = createPinia();

    app.config.errorHandler = (error) => {
      if (shouldIgnoreRuntimeError(error)) return;
      setAppRuntimeError('vue');
    };
    window.addEventListener('error', (event) => {
      if (shouldIgnoreRuntimeError(event)) return;
      setAppRuntimeError('window');
    });
    window.addEventListener('unhandledrejection', (event) => {
      if (shouldIgnoreRuntimeError(event.reason)) return;
      setAppRuntimeError('promise');
    });

    app.use(pinia);
    const { useAuthStore } = await import('./stores/auth');
    await useAuthStore(pinia).initializeSession();
    app.use(elementPlusPlugin);
    app.directive('pagination-label', v2PaginationLabel);
    app.use(v2Router);
    await v2Router.isReady();
    await preloadElementPlusComponents(
      v2Router.currentRoute.value.path === '/login' ? V2_LOGIN_COMPONENTS : V2_WORKSPACE_COMPONENTS
    );
    app.mount('#app');
  } catch {
    const status = document.querySelector<HTMLElement>('.v2-boot__status');
    const retry = document.querySelector<HTMLButtonElement>('.v2-boot__retry');
    if (status) status.textContent = '页面资源没有成功加载，请检查网络后重试。';
    if (retry) retry.hidden = false;
  }
}

void bootstrapV2();
