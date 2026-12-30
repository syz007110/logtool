<template>
  <main class="design-system">
    <header class="design-system__hero">
      <div>
        <p class="design-system__eyebrow">{{ $t('designSystem.eyebrow') }}</p>
        <h1>{{ $t('designSystem.title') }}</h1>
        <p class="design-system__intro">{{ $t('designSystem.intro') }}</p>
      </div>
      <div class="design-system__hero-meta">
        <el-tag effect="plain">{{ $t('designSystem.desktopOnly') }}</el-tag>
        <span>{{ $t('designSystem.sourceOfTruth') }}</span>
      </div>
    </header>

    <el-tabs v-model="activeTab" class="design-system__tabs">
      <el-tab-pane :label="$t('designSystem.tabs.overview')" name="overview">
        <section class="workspace-grid workspace-grid--three">
          <article v-for="item in principles" :key="item.title" class="principle-card">
            <span class="principle-card__index">{{ item.index }}</span>
            <h2>{{ $t(item.title) }}</h2>
            <p>{{ $t(item.description) }}</p>
          </article>
        </section>
        <section class="preview-section">
          <div class="section-heading">
            <div>
              <p class="section-heading__eyebrow">{{ $t('designSystem.sections.workflowEyebrow') }}</p>
              <h2>{{ $t('designSystem.sections.workflow') }}</h2>
            </div>
            <el-tag type="success" effect="light">{{ $t('designSystem.states.ready') }}</el-tag>
          </div>
          <div class="workflow">
            <div v-for="(step, index) in workflowSteps" :key="step.title" class="workflow__step">
              <span class="workflow__number">{{ index + 1 }}</span>
              <div>
                <h3>{{ $t(step.title) }}</h3>
                <p>{{ $t(step.description) }}</p>
              </div>
            </div>
          </div>
        </section>
      </el-tab-pane>

      <el-tab-pane :label="$t('designSystem.tabs.tokens')" name="tokens">
        <section class="preview-section">
          <div class="section-heading">
            <div>
              <p class="section-heading__eyebrow">{{ $t('designSystem.tokenLayers.primitivesEyebrow') }}</p>
              <h2>{{ $t('designSystem.sections.primitives') }}</h2>
            </div>
            <code>--black-white-*</code>
          </div>
          <div class="token-grid token-grid--primitive">
            <div v-for="token in primitiveColorTokens" :key="token.name" class="token-card">
              <span class="token-card__sample" :style="{ background: `var(${token.name})` }"></span>
              <strong>{{ $t(token.label) }}</strong>
              <code>{{ token.name }}</code>
            </div>
          </div>
        </section>

        <section class="preview-section">
          <div class="section-heading">
            <div>
              <p class="section-heading__eyebrow">{{ $t('designSystem.tokenLayers.semanticEyebrow') }}</p>
              <h2>{{ $t('designSystem.sections.colors') }}</h2>
            </div>
            <code>--color-*</code>
          </div>
          <div class="token-grid">
            <div v-for="token in semanticColorTokens" :key="token.name" class="token-card">
              <span class="token-card__sample" :style="{ background: `var(${token.name})` }"></span>
              <strong>{{ $t(token.label) }}</strong>
              <code>{{ token.name }}</code>
            </div>
          </div>
        </section>

        <div class="workspace-grid workspace-grid--two">
          <section class="preview-section">
            <div class="section-heading"><h2>{{ $t('designSystem.sections.type') }}</h2><code>--font-* / --text-*</code></div>
            <div class="type-samples">
              <p class="type-samples__display">{{ $t('designSystem.type.display') }}</p>
              <p class="type-samples__body">{{ $t('designSystem.type.body') }}</p>
              <p class="type-samples__muted">{{ $t('designSystem.type.muted') }}</p>
            </div>
          </section>
          <section class="preview-section">
            <div class="section-heading"><h2>{{ $t('designSystem.sections.spacing') }}</h2><code>--space-*</code></div>
            <div class="spacing-grid">
              <div v-for="token in spacingTokens" :key="token.name" class="spacing-item">
                <span class="spacing-item__sample" :style="{ width: `var(${token.name})`, height: `var(${token.name})` }"></span>
                <code>{{ token.name }}</code>
              </div>
            </div>
          </section>
        </div>
      </el-tab-pane>

      <el-tab-pane :label="$t('designSystem.tabs.components')" name="components">
        <section class="preview-section">
          <div class="section-heading"><h2>{{ $t('designSystem.sections.buttons') }}</h2><code>BaseButton</code></div>
          <div class="component-row">
            <base-button>{{ $t('designSystem.actions.primary') }}</base-button>
            <base-button type="secondary">{{ $t('designSystem.actions.secondary') }}</base-button>
            <base-button type="success">{{ $t('designSystem.actions.success') }}</base-button>
            <base-button type="danger">{{ $t('shared.delete') }}</base-button>
            <base-button type="text">{{ $t('designSystem.actions.text') }}</base-button>
            <base-button loading>{{ $t('designSystem.actions.loading') }}</base-button>
            <base-button disabled>{{ $t('designSystem.actions.disabled') }}</base-button>
          </div>
        </section>

        <section class="preview-section">
          <div class="section-heading"><h2>{{ $t('designSystem.sections.inputs') }}</h2><code>BaseInput / BaseSelect</code></div>
          <div class="form-grid">
            <el-form-item :label="$t('designSystem.labels.normalInput')">
              <base-input v-model="sampleText" :placeholder="$t('designSystem.placeholders.input')" clearable />
            </el-form-item>
            <el-form-item :label="$t('designSystem.labels.select')">
              <base-select v-model="sampleSelect" :options="selectOptions" :placeholder="$t('designSystem.placeholders.select')" clearable />
            </el-form-item>
            <el-form-item :label="$t('designSystem.labels.disabledInput')">
              <base-input :model-value="$t('designSystem.states.disabled')" disabled />
            </el-form-item>
          </div>
        </section>

        <div class="workspace-grid workspace-grid--two">
          <section class="preview-section">
            <div class="section-heading"><h2>{{ $t('designSystem.sections.selection') }}</h2><code>Checkbox / Radio / Switch</code></div>
            <div class="control-stack">
              <base-checkbox v-model="sampleChecked">{{ $t('designSystem.labels.checkbox') }}</base-checkbox>
              <base-radio v-model="sampleRadio" label="a">{{ $t('designSystem.labels.radioA') }}</base-radio>
              <base-radio v-model="sampleRadio" label="b">{{ $t('designSystem.labels.radioB') }}</base-radio>
              <div class="inline-control"><base-switch v-model="sampleSwitch" /><span>{{ $t('designSystem.labels.switch') }}</span></div>
            </div>
          </section>
          <section class="preview-section">
            <div class="section-heading"><h2>{{ $t('designSystem.sections.containers') }}</h2><code>BaseCard / BaseTag</code></div>
            <base-card :title="$t('designSystem.labels.card')" :shadow="false" class="demo-card">
              <p>{{ $t('designSystem.type.body') }}</p>
              <div class="component-row">
                <base-tag type="success">{{ $t('designSystem.states.online') }}</base-tag>
                <base-tag type="warning">{{ $t('designSystem.states.pending') }}</base-tag>
                <base-tag type="danger">{{ $t('designSystem.states.offline') }}</base-tag>
              </div>
            </base-card>
          </section>
        </div>
      </el-tab-pane>

      <el-tab-pane :label="$t('designSystem.tabs.states')" name="states">
        <section class="preview-section">
          <div class="section-heading"><h2>{{ $t('designSystem.sections.statuses') }}</h2><code>Alert / Tag / Empty</code></div>
          <div class="status-grid">
            <base-alert :title="$t('designSystem.states.success')" type="success" show-icon :closable="false" />
            <base-alert :title="$t('designSystem.states.warning')" type="warning" show-icon :closable="false" />
            <base-alert :title="$t('designSystem.states.error')" type="error" show-icon :closable="false" />
            <base-alert :title="$t('designSystem.states.info')" type="info" show-icon :closable="false" />
          </div>
          <div class="component-row status-tags">
            <base-tag type="success">{{ $t('designSystem.states.online') }}</base-tag>
            <base-tag type="warning">{{ $t('designSystem.states.pending') }}</base-tag>
            <base-tag type="danger">{{ $t('designSystem.states.offline') }}</base-tag>
            <base-tag>{{ $t('designSystem.states.unknown') }}</base-tag>
          </div>
        </section>
        <div class="workspace-grid workspace-grid--two">
          <section class="preview-section state-demo"><h2>{{ $t('designSystem.sections.empty') }}</h2><base-empty :description="$t('designSystem.states.empty')" /></section>
          <section class="preview-section">
            <div class="section-heading"><h2>{{ $t('designSystem.sections.dialog') }}</h2><code>BaseDialog</code></div>
            <p class="section-copy">{{ $t('designSystem.descriptions.dialog') }}</p>
            <base-button @click="dialogVisible = true">{{ $t('designSystem.actions.openDialog') }}</base-button>
            <base-dialog v-model="dialogVisible" :title="$t('designSystem.labels.dialogTitle')" width="420px">
              <p class="dialog-copy">{{ $t('designSystem.descriptions.dialogContent') }}</p>
              <template #footer><base-button type="secondary" @click="dialogVisible = false">{{ $t('shared.close') }}</base-button></template>
            </base-dialog>
          </section>
        </div>
      </el-tab-pane>

      <el-tab-pane :label="$t('designSystem.tabs.patterns')" name="patterns">
        <section class="preview-section">
          <div class="section-heading">
            <div>
              <p class="section-heading__eyebrow">{{ $t('designSystem.sections.realPageEyebrow') }}</p>
              <h2>{{ $t('designSystem.sections.loginPage') }}</h2>
            </div>
            <el-tag type="success" effect="light">{{ $t('designSystem.states.realPage') }}</el-tag>
          </div>
          <p class="section-copy design-system__case-copy">{{ $t('designSystem.descriptions.loginPage') }}</p>
          <login-page preview />
        </section>
        <section class="preview-section">
          <div class="section-heading"><div><p class="section-heading__eyebrow">{{ $t('designSystem.sections.patternEyebrow') }}</p><h2>{{ $t('designSystem.sections.listPage') }}</h2></div><code>Page template</code></div>
          <div class="template-shell">
            <div class="template-shell__toolbar"><div><h3>{{ $t('designSystem.templates.logsTitle') }}</h3><p>{{ $t('designSystem.templates.logsDescription') }}</p></div><base-button size="small">{{ $t('designSystem.actions.create') }}</base-button></div>
            <div class="template-shell__filters"><base-input :placeholder="$t('designSystem.placeholders.search')" clearable /><base-select :options="selectOptions" :placeholder="$t('designSystem.placeholders.status')" clearable /><base-button type="secondary">{{ $t('shared.search') }}</base-button></div>
            <base-table :data="tableRows" stripe border>
              <el-table-column prop="name" :label="$t('designSystem.table.name')" />
              <el-table-column prop="status" :label="$t('shared.status')" />
              <el-table-column prop="updated" :label="$t('shared.updated')" />
              <el-table-column :label="$t('shared.operation')" width="130"><template #default><base-button type="text" size="small">{{ $t('shared.details') }}</base-button></template></el-table-column>
            </base-table>
            <div class="template-shell__pagination"><base-pagination :total="36" :page-size="5" layout="prev, pager, next" /></div>
          </div>
        </section>
      </el-tab-pane>
    </el-tabs>
  </main>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseAlert from '../components/base/Alert.vue'
import BaseButton from '../components/base/Button.vue'
import BaseCard from '../components/base/Card.vue'
import BaseCheckbox from '../components/base/Checkbox.vue'
import BaseDialog from '../components/base/Dialog.vue'
import BaseEmpty from '../components/base/Empty.vue'
import BaseInput from '../components/base/Input.vue'
import BasePagination from '../components/base/Pagination.vue'
import BaseRadio from '../components/base/Radio.vue'
import BaseSelect from '../components/base/Select.vue'
import BaseSwitch from '../components/base/Switch.vue'
import BaseTable from '../components/base/Table.vue'
import BaseTag from '../components/base/Tag.vue'
import LoginPage from './Login.vue'

const { t } = useI18n()
const activeTab = ref('overview')
const sampleText = ref('')
const sampleSelect = ref('')
const sampleChecked = ref(true)
const sampleRadio = ref('a')
const sampleSwitch = ref(true)
const dialogVisible = ref(false)

const principles = [
  { index: '01', title: 'designSystem.principles.tokens', description: 'designSystem.principles.tokensDescription' },
  { index: '02', title: 'designSystem.principles.components', description: 'designSystem.principles.componentsDescription' },
  { index: '03', title: 'designSystem.principles.evidence', description: 'designSystem.principles.evidenceDescription' }
]
const workflowSteps = [
  { title: 'designSystem.workflow.define', description: 'designSystem.workflow.defineDescription' },
  { title: 'designSystem.workflow.compose', description: 'designSystem.workflow.composeDescription' },
  { title: 'designSystem.workflow.accept', description: 'designSystem.workflow.acceptDescription' }
]
const primitiveColorTokens = [
  { name: '--black-white-black', label: 'designSystem.tokens.black' },
  { name: '--black-white-white', label: 'designSystem.tokens.white' },
  { name: '--gray-50', label: 'designSystem.tokens.gray50' },
  { name: '--gray-200', label: 'designSystem.tokens.gray200' },
  { name: '--gray-500', label: 'designSystem.tokens.gray500' },
  { name: '--gray-900', label: 'designSystem.tokens.gray900' },
  { name: '--blue-50', label: 'designSystem.tokens.blue50' },
  { name: '--blue-700', label: 'designSystem.tokens.blue700' }
]
const semanticColorTokens = [
  { name: '--color-background-page', label: 'designSystem.tokens.page' },
  { name: '--color-background-subtle', label: 'designSystem.tokens.subtleBackground' },
  { name: '--color-surface-card', label: 'designSystem.tokens.card' },
  { name: '--color-text-primary', label: 'designSystem.tokens.primaryText' },
  { name: '--color-text-secondary', label: 'designSystem.tokens.secondaryText' },
  { name: '--color-text-link', label: 'designSystem.tokens.link' },
  { name: '--color-border-default', label: 'designSystem.tokens.border' },
  { name: '--color-action-primary', label: 'designSystem.tokens.primaryAction' }
]
const spacingTokens = ['--space-1', '--space-2', '--space-3', '--space-4', '--space-6', '--space-8', '--space-12'].map(name => ({ name }))
const selectOptions = computed(() => [
  { value: 'online', label: t('designSystem.states.online') },
  { value: 'pending', label: t('designSystem.states.pending') },
  { value: 'offline', label: t('designSystem.states.offline') }
])
const tableRows = computed(() => [
  { name: t('designSystem.table.rowOne'), status: t('designSystem.states.online'), updated: '2026-12-21 10:20' },
  { name: t('designSystem.table.rowTwo'), status: t('designSystem.states.pending'), updated: '2026-12-20 16:45' },
  { name: t('designSystem.table.rowThree'), status: t('designSystem.states.offline'), updated: '2026-12-19 09:10' }
])
</script>

<style scoped>
.design-system { min-height: 100vh; padding: 48px clamp(24px, 5vw, 80px); background: var(--color-background-page); color: var(--color-text-primary); font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; box-sizing: border-box; }
.design-system__hero, .design-system__tabs { max-width: 1240px; margin: 0 auto; }
.design-system__hero { display: flex; justify-content: space-between; gap: 32px; align-items: flex-start; margin-bottom: 28px; }
.design-system__eyebrow, .section-heading__eyebrow { margin: 0 0 8px; color: var(--color-text-link); font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; }
.design-system h1 { margin: 0; font-size: clamp(30px, 4vw, 44px); line-height: 1.15; letter-spacing: -.03em; }
.design-system__intro { max-width: 700px; margin: 14px 0 0; color: var(--color-text-secondary); line-height: 1.7; }
.design-system__hero-meta { display: flex; flex-direction: column; align-items: flex-end; gap: 10px; color: var(--color-text-tertiary); font-size: 12px; white-space: nowrap; }
.design-system__tabs :deep(.el-tabs__header) { margin-bottom: 24px; }
.preview-section, .principle-card { border: 1px solid var(--color-border-default); border-radius: var(--radius-lg); background: var(--color-surface-card); box-shadow: var(--card-shadow); }
.preview-section { margin-bottom: 20px; padding: 24px; }
.workspace-grid { display: grid; gap: 20px; margin-bottom: 20px; }
.workspace-grid--two { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.workspace-grid--three { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.principle-card { min-height: 170px; padding: 22px; }
.principle-card__index { color: var(--color-text-link); font-size: 12px; font-weight: 700; }
.principle-card h2 { margin: 30px 0 8px; font-size: 19px; }
.principle-card p, .workflow p, .section-copy, .demo-card p, .dialog-copy { margin: 0; color: var(--color-text-secondary); line-height: 1.6; }
.design-system__case-copy { margin-bottom: 18px; }
.section-heading { display: flex; justify-content: space-between; gap: 16px; align-items: flex-start; margin-bottom: 18px; }
.section-heading h2 { margin: 0; font-size: 18px; }
.section-heading code { color: var(--color-text-tertiary); font-size: 11px; }
.workflow { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
.workflow__step { display: flex; gap: 12px; padding: 16px; border-radius: var(--radius-md); background: var(--color-background-subtle); }
.workflow__number { display: grid; flex: none; place-items: center; width: 28px; height: 28px; border-radius: var(--radius-full); background: var(--color-action-primary); color: var(--color-action-on-primary); font-size: 12px; font-weight: 700; }
.workflow h3 { margin: 2px 0 6px; font-size: 15px; }
.workflow p { font-size: 13px; }
.token-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; }
.token-card { display: grid; gap: 8px; min-width: 0; padding: 12px; border: 1px solid var(--color-border-default); border-radius: var(--radius-md); }
.token-card__sample { display: block; height: 64px; border: 1px solid var(--color-border-default); border-radius: var(--radius-sm); }
.token-card strong { overflow: hidden; font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
code { color: var(--color-text-tertiary); font-family: "SFMono-Regular", Consolas, monospace; font-size: 11px; }
.type-samples { display: grid; gap: 12px; }
.type-samples p { margin: 0; }
.type-samples__display { font-size: 28px; font-weight: 700; letter-spacing: -.02em; }
.type-samples__body { font-size: 16px; line-height: 1.6; }
.type-samples__muted { color: var(--color-text-tertiary); font-size: 13px; }
.spacing-grid { display: flex; align-items: flex-end; gap: 18px; min-height: 100px; flex-wrap: wrap; }
.spacing-item { display: grid; justify-items: center; gap: 8px; }
.spacing-item__sample { display: block; max-width: 48px; background: var(--color-action-primary); }
.component-row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.form-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 20px; }
.form-grid :deep(.el-form-item) { margin: 0; }
.control-stack { display: grid; gap: 16px; }
.inline-control { display: flex; align-items: center; gap: 10px; color: var(--color-text-secondary); font-size: 14px; }
.demo-card :deep(.el-card__body) { display: grid; gap: 14px; }
.status-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-bottom: 18px; }
.status-tags { padding-top: 4px; }
.state-demo { min-height: 260px; }
.state-demo :deep(.el-empty) { padding: 28px 0 0; }
.template-shell { padding: 20px; border: 1px solid var(--color-border-default); border-radius: var(--radius-md); background: var(--color-background-subtle); }
.template-shell__toolbar, .template-shell__filters, .template-shell__pagination { display: flex; align-items: center; gap: 12px; }
.template-shell__toolbar { justify-content: space-between; margin-bottom: 20px; }
.template-shell__toolbar h3 { margin: 0 0 5px; font-size: 18px; }
.template-shell__toolbar p { margin: 0; color: var(--color-text-secondary); font-size: 13px; }
.template-shell__filters { margin-bottom: 18px; }
.template-shell__filters :deep(.el-input), .template-shell__filters :deep(.el-select) { width: 220px; }
.template-shell__pagination { justify-content: flex-end; padding-top: 18px; }
@media (max-width: 900px) { .workspace-grid--three, .workflow, .token-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } .form-grid { grid-template-columns: 1fr; } }
@media (max-width: 680px) { .design-system { padding: 28px 16px; } .design-system__hero { flex-direction: column; } .design-system__hero-meta { align-items: flex-start; } .workspace-grid--two, .workspace-grid--three, .workflow, .token-grid, .status-grid { grid-template-columns: 1fr; } .template-shell__toolbar, .template-shell__filters { align-items: stretch; flex-direction: column; } .template-shell__filters :deep(.el-input), .template-shell__filters :deep(.el-select) { width: 100%; } }
</style>
