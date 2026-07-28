<template>
  <main class="login-page">
    <aside class="login-showcase" aria-label="系统说明">
      <div class="login-brand">
        <span class="login-brand__mark">ID</span>
        <div>
          <strong>ID 业务管理</strong>
          <span>Internal Operations Console</span>
        </div>
      </div>

      <div class="login-showcase__content">
        <p class="eyebrow">专业业务工作台</p>
        <h1>把订单、余额与续费任务<br />放进同一套工作流</h1>
        <p>面向内部运营团队的集中管理入口。敏感资料默认脱敏，关键操作保留权限校验与审计记录。</p>
      </div>

      <ul class="login-capabilities" aria-label="系统能力">
        <li>
          <span>01</span>
          <div>
            <strong>清晰的任务流</strong>
            <small>录单、匹配、扣款、开通与续费状态连贯呈现</small>
          </div>
        </li>
        <li>
          <span>02</span>
          <div>
            <strong>完整的账务视图</strong>
            <small>余额、成本、汇率与利润在对应业务页面中独立管理</small>
          </div>
        </li>
        <li>
          <span>03</span>
          <div>
            <strong>受控的敏感访问</strong>
            <small>完整 ID、密码与密保资料按权限查看并写入审计日志</small>
          </div>
        </li>
      </ul>
    </aside>

    <section class="login-panel">
      <div class="login-heading">
        <p class="eyebrow">管理员登录</p>
        <h2>欢迎回到工作台</h2>
        <p class="v2-login-note">使用内部管理员账号继续，本系统不提供用户注册。</p>
      </div>

      <el-form
        id="v2-admin-login-form"
        ref="formRef"
        :model="form"
        :rules="rules"
        :aria-busy="loading"
        :aria-describedby="loginError ? 'v2-login-error-message' : undefined"
        label-position="top"
        @submit.prevent="submit"
      >
        <el-form-item prop="username">
          <template #label>
            <FieldHelpLabel
              label="管理员账号"
              purpose="新版后台的内部登录账号，由部署初始化或管理员配置。"
              example="输入新版后台管理员用户名。"
            />
          </template>
          <el-input
            v-model.trim="form.username"
            autocomplete="username"
            maxlength="80"
            name="username"
          />
        </el-form-item>

        <el-form-item prop="password">
          <template #label>
            <FieldHelpLabel
              label="密码"
              purpose="用于验证新版后台管理员身份。"
              example="输入新版后台管理员密码。"
            />
          </template>
          <el-input
            v-model="form.password"
            type="password"
            autocomplete="current-password"
            maxlength="160"
            name="password"
            show-password
          />
        </el-form-item>

        <el-form-item prop="mfaCode">
          <template #label>
            <FieldHelpLabel
              label="动态验证码 / 恢复码"
              purpose="账号启用 MFA 后才需要填写。"
              example="未启用 MFA 可以留空。"
            />
          </template>
          <el-input
            v-model.trim="form.mfaCode"
            autocomplete="one-time-code"
            inputmode="numeric"
            maxlength="64"
            name="one-time-code"
            placeholder="未启用 MFA 可留空"
          />
        </el-form-item>

        <div
          v-if="loginError"
          id="v2-login-error-message"
          class="login-error"
          role="alert"
          aria-live="assertive"
        >
          <strong>登录失败</strong>
          <span>{{ loginError }}</span>
        </div>

        <AppButton
          variant="primary"
          class="full-button"
          native-type="submit"
          :disabled="loading"
          :loading="loading"
        >
          登录新版后台
        </AppButton>

        <p class="v2-login-security">登录与敏感字段访问均受权限和审计策略保护</p>
      </el-form>
    </section>
  </main>
</template>

<script setup lang="ts">
import type { FormInstance, FormRules } from 'element-plus';
import { ElMessage } from 'element-plus/es/components/message/index.mjs';
import { reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { getApiErrorMessage } from '@/api/client';
import AppButton from '@/components/ui/AppButton.vue';
import FieldHelpLabel from '@/components/ui/FieldHelpLabel.vue';
import { useAuthStore } from '@/stores/auth';

const router = useRouter();
const route = useRoute();
const authStore = useAuthStore();
const formRef = ref<FormInstance>();
const loading = ref(false);
const loginError = ref('');

const form = reactive({
  username: '',
  password: '',
  mfaCode: ''
});

const rules: FormRules<typeof form> = {
  username: [{ required: true, message: '请输入管理员账号', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }]
};

async function submit() {
  if (loading.value) return;

  const valid = await formRef.value?.validate().catch(() => false);
  if (!valid) return;

  loading.value = true;
  loginError.value = '';
  try {
    await authStore.login(form.username, form.password, form.mfaCode || undefined);
    await router.push(getLoginRedirectPath());
  } catch (error) {
    loginError.value = getLoginErrorMessage(error);
    ElMessage.error(loginError.value);
  } finally {
    loading.value = false;
  }
}

function getLoginRedirectPath() {
  const redirect = Array.isArray(route.query.redirect)
    ? route.query.redirect[0]
    : route.query.redirect;

  if (typeof redirect === 'string' && redirect.startsWith('/v2') && !redirect.startsWith('//')) {
    return redirect;
  }

  return '/v2';
}

function getLoginErrorMessage(error: unknown) {
  const message = getApiErrorMessage(error);

  if (message.includes('登录状态无效') || message.includes('登录状态已过期')) {
    return '账号、密码或动态验证码不正确，请检查后重试。';
  }

  return message;
}

watch(
  () => [form.username, form.password, form.mfaCode],
  () => {
    loginError.value = '';
  }
);
</script>

<style scoped>
.v2-login-note {
  margin: 10px 0 0;
  color: var(--el-text-color-secondary);
  font-size: 14px;
  line-height: 1.65;
}

.v2-login-security {
  margin: 14px 0 0;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.5;
  text-align: center;
}
</style>
