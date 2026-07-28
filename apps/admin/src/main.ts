import 'element-plus/dist/index.css';
import './styles/main.css';

import { createPinia } from 'pinia';
import { createApp } from 'vue';
import App from './App.vue';
import { elementPlusPlugin } from './plugins/element-plus';
import { router } from './router';
import { setAppRuntimeError, shouldIgnoreRuntimeError } from './runtime/appRuntimeError';

const app = createApp(App);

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

app.use(createPinia());
app.use(router);
app.use(elementPlusPlugin);
app.mount('#app');
