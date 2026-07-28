import 'element-plus/dist/index.css';
import './styles/main.css';

import { createPinia } from 'pinia';
import { createApp } from 'vue';
import V2App from './V2App.vue';
import { elementPlusPlugin } from './plugins/element-plus';
import { setAppRuntimeError, shouldIgnoreRuntimeError } from './runtime/appRuntimeError';
import { v2Router } from './v2-router';

const app = createApp(V2App);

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
app.use(v2Router);
app.use(elementPlusPlugin);
app.mount('#app');
