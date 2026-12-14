<template>
  <div class="roles-container">
    <!-- 统一卡片：包含操作栏和列表 -->
    <el-card class="main-card">
      <!-- 操作栏 -->
      <div class="action-bar">
        <div class="action-section">
          <el-button type="primary" @click="resetForm(); showAddDialog = true" v-if="$store.getters['auth/hasPermission']('role:manage')">
            <el-icon><Plus /></el-icon>
            {{ $t('roles.addRole') }}
          </el-button>
        </div>
      </div>
      
      <!-- 角色列表 - 固定表头 -->
      <div class="table-container">
        <el-table
          :data="roles"
          :loading="loading"
          :height="tableHeight"
          style="width: 100%"
          v-loading="loading"
        >
        <el-table-column :label="$t('roles.name')" min-width="180">
          <template #default="{ row }">{{ locale.startsWith('en') ? row.nameEn : row.nameZh }}</template>
        </el-table-column>
        <el-table-column prop="code" :label="$t('roles.code')" min-width="150" />
        <el-table-column :label="$t('shared.operation')" width="180" fixed="right" align="left">
          <template #default="{ row }">
            <div class="operation-buttons">
              <el-button
                text
                size="small"
                @click="handleEdit(row)"
                v-if="$store.getters['auth/hasPermission']('role:manage')"
                :aria-label="$t('shared.edit')"
                :title="$t('shared.edit')"
              >
                {{ $t('shared.edit') }}
              </el-button>
              <template v-if="$store.getters['auth/hasPermission']('role:manage')">
                <el-tooltip
                  v-if="isDeleteDisabled(row)"
                  effect="dark"
                  :content="deleteDisabledReason(row)"
                >
                  <span>
                    <el-button
                      text
                      size="small"
                      :disabled="true"
                      class="btn-danger-text"
                      :aria-label="$t('shared.delete')"
                      :title="$t('shared.delete')"
                    >
                      {{ $t('shared.delete') }}
                    </el-button>
                  </span>
                </el-tooltip>
                <el-button
                  v-else
                  text
                  size="small"
                  class="btn-danger-text"
                  @click="handleDelete(row)"
                  :aria-label="$t('shared.delete')"
                  :title="$t('shared.delete')"
                >
                  {{ $t('shared.delete') }}
                </el-button>
              </template>
            </div>
          </template>
        </el-table-column>
      </el-table>
      </div>
      
      <!-- 分页 -->
      <div class="pagination-wrapper">
        <el-pagination
          :current-page="currentPage"
          :page-size="pageSize"
          :page-sizes="[10, 20, 50, 100]"
          :total="total"
          layout="total, sizes, prev, pager, next, jumper"
          @size-change="handleSizeChange"
          @current-change="handleCurrentChange"
        />
      </div>
    </el-card>
    
    <!-- 添加/编辑角色对话框 -->
    <el-dialog
      v-model="showAddDialog"
      destroy-on-close
      :title="editingRole ? $t('roles.editRole') : $t('roles.addRole')"
      width="600px"
      class="app-dialog management-dialog"
      align-center
    >
      <el-form
        ref="roleFormRef"
        :model="roleForm"
        :rules="rules"
        label-width="100px"
      >
        <el-form-item :label="$t('roles.code')" prop="code">
          <el-input v-model.trim="roleForm.code" :disabled="!!editingRole" maxlength="64" />
        </el-form-item>
        <el-form-item :label="$t('roles.nameZh')" prop="nameZh">
          <el-input v-model.trim="roleForm.nameZh" :disabled="editingRole?.isSystem" maxlength="100" />
        </el-form-item>
        <el-form-item :label="$t('roles.nameEn')" prop="nameEn">
          <el-input v-model.trim="roleForm.nameEn" :disabled="editingRole?.isSystem" :maxlength="editingRole ? 100 : 50" />
        </el-form-item>
        <el-form-item :label="$t('roles.permissions')" prop="permissions">
          <div class="permission-tree-container">
            <el-tree
              ref="permTreeRef"
              :data="permissionTree"
              :default-checked-keys="checkedPermissionCodes"
              node-key="key"
              show-checkbox
              default-expand-all
              :props="treeProps"
              :check-strictly="false"
              :disabled="isAdminRole"
              class="ant-design-tree"
            >
              <template #default="{ data }">
                <div class="tree-node-content">
                  <span class="tree-node-label">{{ data.label }}</span>
                </div>
              </template>
            </el-tree>
            <div v-if="isAdminRole" class="admin-permission-notice">
              <el-icon><InfoFilled /></el-icon>
              <span>{{ $t('roles.adminNotice') }}</span>
            </div>
          </div>
        </el-form-item>
      </el-form>
      
      <template #footer>
        <el-button type="default" @click="showAddDialog = false">{{ $t('shared.cancel') }}</el-button>
        <el-button type="primary" @click="handleSave" :loading="saving" :disabled="!permissionsLoaded || isAdminRole">
          {{ $t('shared.save') }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script>
import { ref, reactive, computed, onMounted } from 'vue'
import { useStore } from 'vuex'
import { ElMessage } from 'element-plus'
import { useDeleteConfirm } from '@/composables/useDeleteConfirm'
import { InfoFilled, Plus } from '@element-plus/icons-vue'
import api from '../api'
import { useI18n } from 'vue-i18n'
import { getTableHeight } from '@/utils/tableHeight'
import { notifyApiError } from '@/utils/apiError'

export default {
  name: 'Roles',
  components: {
    InfoFilled,
    Plus
  },
  setup() {
    const store = useStore()
    const { t, locale } = useI18n()
    
    // 响应式数据
    const loading = ref(false)
    const saving = ref(false)
    const showAddDialog = ref(false)
    const editingRole = ref(null)
    const permissionsLoaded = ref(false)
    const permissionGroupsMeta = ref([])
    const permTreeRef = ref(null)
    const currentPage = ref(1)
    const pageSize = ref(20)
    
    // 分页节流和去重机制
    const rolesLoading = ref(false)
    const lastRolesLoadAt = ref(0)
    
    const roleFormRef = ref(null)
    const roleForm = reactive({ code: '', nameZh: '', nameEn: '' })
    const rules = {
      code: [{ required: true, pattern: /^[a-z][a-z0-9_:-]{1,63}$/, message: t('roles.rules.codeInvalid'), trigger: 'blur' }],
      nameZh: [{ required: true, message: t('roles.rules.nameRequired'), trigger: 'blur' }],
      nameEn: [{ required: true, message: t('roles.rules.nameRequired'), trigger: 'blur' }]
    }

    // 计算属性
    const roles = computed(() => store.getters['users/rolesList'])
    const total = computed(() => store.getters['users/rolesTotalCount'])
    
    // 表格高度计算（固定表头）
    const tableHeight = computed(() => {
      return getTableHeight('basic')
    })

    const permissionGroups = computed(() => permissionGroupsMeta.value || [])

    const isAdminRole = computed(() => Boolean(editingRole.value?.isSuperAdmin))

    // 构建树形数据 - 从数据库动态读取权限并分组
    const permissionTree = computed(() => {
      const treeData = permissionGroups.value.map(group => {
        const groupLabel = getGroupLabel(group)
        const children = group.permissions.filter(permission => permission.code).map(permission => ({
          key: permission.code,
          label: getPermissionLabel(permission, groupLabel),
          description: permission.description
        }))
        return {
          key: `${group.group_key || 'other'}_management`,
          label: groupLabel,
          children
        }
      }).filter(group => Array.isArray(group.children) && group.children.length > 0)

      // 如果当前编辑的是管理员角色，返回所有权限且禁用
      if (isAdminRole.value) {
        return treeData.map(group => ({
          ...group,
          children: group.children.map(child => ({
            ...child,
            disabled: true // 管理员角色的权限不可修改
          }))
        }))
      }

      return treeData
    })
    const treeProps = { label: 'label', children: 'children', disabled: 'disabled' }
    
    // 方法
    const loadRoles = async (options = {}) => {
      const silent = options && options.silent === true
      const force = options && options.force === true
      const now = Date.now()
      if (!force && now - lastRolesLoadAt.value < 2000) {
        return
      }
      if (!force && rolesLoading.value) {
        return
      }
      try {
        rolesLoading.value = true
        loading.value = true
        lastRolesLoadAt.value = now
        await store.dispatch('users/fetchRoles', {
          page: currentPage.value,
          limit: pageSize.value
        })
      } catch (error) {
        if (!silent) {
          notifyApiError(error, t('roles.loadFailed'))
        } else {
          console.warn('加载角色失败(已静默):', error?.message || error)
        }
      } finally {
        rolesLoading.value = false
        loading.value = false
      }
    }
    
    const handleSizeChange = (size) => {
      pageSize.value = size
      currentPage.value = 1
      loadRoles({ force: true })
    }
    
    const handleCurrentChange = (page) => {
      currentPage.value = page
      loadRoles({ force: true })
    }

    const loadPermissions = async () => {
      try {
        const res = await api.permissions.getList()
        permissionGroupsMeta.value = res.data.permissionGroups
        permissionsLoaded.value = true
      } catch (e) {
        console.error('Failed to load permissions:', e)
        notifyApiError(e, t('roles.loadPermsFailed'))
      }
    }
    
    const resetForm = () => {
      Object.assign(roleForm, { code: '', nameZh: '', nameEn: '' })
      editingRole.value = null
    }

    const checkedPermissionCodes = computed(() => isAdminRole.value
      ? permissionTree.value.flatMap(group => group.children.map(child => child.key))
      : editingRole.value?.permissionCodes ?? [])

    const handleEdit = row => {
      editingRole.value = row
      Object.assign(roleForm, { code: row.code, nameZh: row.nameZh, nameEn: row.nameEn })
      showAddDialog.value = true
    }

    // 使用删除确认 composable pattern
    const { confirmDelete } = useDeleteConfirm()

    const handleDelete = async (row) => {
      try {
        const confirmed = await confirmDelete(row, {
          message: t('roles.deleteConfirmText'),
          title: t('roles.deleteConfirmTitle')
        })

        if (!confirmed) return

        await store.dispatch('users/deleteRole', row.id)
        ElMessage.success(t('shared.messages.deleteSuccess'))
        loadRoles({ force: true })
      } catch (error) {
        notifyApiError(error, t('shared.messages.deleteFailed'))
        console.error('删除角色失败:', error)
      }
    }
    
    const handleSave = async () => {
      try {
        saving.value = true
        if (!permissionsLoaded.value || isAdminRole.value || !permTreeRef.value) return
        await roleFormRef.value.validate()
        const permissionCodes = permTreeRef.value.getCheckedKeys(true)
        const { code, nameZh, nameEn } = roleForm
        if (editingRole.value) {
          const data = { permissionCodes }
          if (!editingRole.value.isSystem) Object.assign(data, { nameZh, nameEn })
          await store.dispatch('users/updateRole', { id: editingRole.value.id, data })
          ElMessage.success(t('shared.messages.updateSuccess'))
        } else {
          await store.dispatch('users/createRole', { code, nameZh, nameEn, permissionCodes })
          ElMessage.success(t('shared.messages.createSuccess'))
        }
        showAddDialog.value = false
        resetForm()
        loadRoles({ force: true })
      } catch (error) {
        notifyApiError(error, t('shared.messages.saveFailed'))
      } finally {
        saving.value = false
      }
    }

    const isDeleteDisabled = row => row.isSystem
    const deleteDisabledReason = () => t('roles.deleteDisabled.builtInRole')

    onMounted(() => {
      loadRoles({ force: true })
      loadPermissions()
    })

    function getGroupLabel (group) {
      const i18nKey = String(group?.i18n_key || '').trim()
      if (i18nKey) {
        const translated = t(i18nKey)
        if (translated && translated !== i18nKey) return translated
      }
      const zh = String(group?.name_zh || '').trim()
      const en = String(group?.name_en || '').trim()
      return zh || en || String(group?.group_key || 'other')
    }

    function getPermissionLabel (permission, groupLabel) {
      const normalizedName = String(permission.code || '').toLowerCase()
      if (!normalizedName) {
        return permission?.description || ''
      }

      const overrideKey = `roles.permissionLabels.${normalizedName.replace(/:/g, '.')}`
      const overrideText = t(overrideKey)
      if (overrideText && overrideText !== overrideKey) {
        return overrideText
      }

      const segments = normalizedName.split(':')
      const actionSegment = segments[1] || 'default'
      const actionKey = actionSegment.replace(/[^a-z_]/g, '') || 'default'
      const actionI18nKey = `roles.permissionActions.${actionKey}`
      const translatedAction = t(actionI18nKey)
      const actionLabel = translatedAction && translatedAction !== actionI18nKey
        ? translatedAction
        : actionSegment.toUpperCase()

      const baseLabel = groupLabel || t('roles.permissionGroups.other')

      if (actionLabel) {
        return `${baseLabel} · ${actionLabel}`
      }

      return permission?.description || permission.code || baseLabel
    }
    
    return {
      loading,
      saving,
      showAddDialog,
      editingRole,
      roleForm,
      roleFormRef,
      resetForm,
      rules,
      roles,
      permissionTree,
      checkedPermissionCodes,
      treeProps,
      permTreeRef,
      isAdminRole,
      handleEdit,
      handleDelete,
      handleSave,
      isDeleteDisabled,
      deleteDisabledReason,
      tableHeight,
      currentPage,
      pageSize,
      total,
      locale,
      permissionsLoaded,
      handleSizeChange,
      handleCurrentChange
    }
  }
}
</script>

<style scoped>
.roles-container {
  height: calc(100vh - 64px);
  background: rgb(var(--background));
  padding: 24px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.main-card {
  border-radius: var(--radius-lg);
  box-shadow: var(--card-shadow);
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.main-card :deep(.el-card__body) {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
  padding: 20px 20px 4px 20px; /* 底部 padding 减少到 4px */
}

.action-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
}

.search-section {
  display: flex;
  align-items: center;
}

.action-section {
  display: flex;
  gap: 10px;
}

.operation-buttons {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.operation-buttons :deep(.el-button + .el-button) {
  margin-left: 0 !important;
}

/* Dialog 视口布局由 design-tokens 全局 --dialog-* 提供；此处仅保留权限列表滚动条细节 */
:deep(.management-dialog .el-dialog__body) {
  padding-right: 14px;
  scrollbar-gutter: stable;
}

/* 表格容器 - 固定表头 */
.table-container {
  flex: 1;
  overflow: hidden;
  min-height: 0;
  display: flex;
  flex-direction: column;
  width: 100%;
}

.table-container :deep(.el-table) {
  flex: 1;
}

.table-container :deep(.el-table__body-wrapper) {
  overflow-y: auto !important;
}

.pagination-wrapper {
  padding: 8px 0 12px 0;
  display: flex;
  justify-content: center;
}

h4 {
  margin: 10px 0;
  color: rgb(var(--text-primary));
  font-size: 14px;
}

.el-checkbox {
  display: block;
  margin-bottom: 8px;
}

/* Ant Design Tree Styles */
.permission-tree-container {
  border: 1px solid rgb(var(--border));
  border-radius: var(--radius-sm);
  padding: 8px;
  background: rgb(var(--background));
  max-height: none;
  overflow: visible;
  width: 100%;
  box-sizing: border-box;
}

.ant-design-tree {
  background: transparent;
}

.ant-design-tree :deep(.el-tree-node) {
  margin-bottom: 4px;
}

.ant-design-tree :deep(.el-tree-node__content) {
  height: 32px;
  line-height: 32px;
  padding: 0 8px;
  border-radius: var(--radius-xs);
  transition: all 0.2s;
}

.ant-design-tree :deep(.el-tree-node__content:hover) {
  background-color: rgb(var(--bg-secondary));
}

.ant-design-tree :deep(.el-tree-node.is-checked > .el-tree-node__content) {
  background-color: rgb(var(--bg-info-primary));
  border-color: rgb(var(--border-info-primary));
}

.ant-design-tree :deep(.el-tree-node__expand-icon) {
  color: rgb(var(--text-secondary));
  font-size: 12px;
  margin-right: 4px;
}

.ant-design-tree :deep(.el-checkbox) {
  margin-right: 8px;
}

.ant-design-tree :deep(.el-checkbox__input.is-disabled .el-checkbox__inner) {
  background-color: rgb(var(--bg-secondary));
  border-color: rgb(var(--border));
  cursor: not-allowed;
}

.ant-design-tree :deep(.el-checkbox__input.is-disabled.is-checked .el-checkbox__inner) {
  background-color: rgb(var(--primary));
  border-color: rgb(var(--primary));
}

.tree-node-content {
  display: flex;
  align-items: center;
  width: 100%;
}

.tree-node-label {
  font-size: 14px;
  color: rgb(var(--text-primary));
  font-weight: 400;
}

.admin-permission-notice {
  display: flex;
  align-items: center;
  padding: 8px 12px;
  background: rgb(var(--bg-warning));
  border: 1px solid rgb(var(--border-warning));
  border-radius: var(--radius-xs);
  margin-top: 8px;
  color: rgb(var(--text-warning));
  font-size: 12px;
}

.admin-permission-notice .el-icon {
  margin-right: 4px;
  font-size: 14px;
}

/* 禁用状态的样式 */
.ant-design-tree :deep(.el-tree-node.is-disabled .el-tree-node__content) {
  background-color: rgb(var(--bg-secondary));
  color: rgb(var(--text-disabled));
  cursor: not-allowed;
}

.ant-design-tree :deep(.el-tree-node.is-disabled .el-tree-node__content:hover) {
  background-color: rgb(var(--bg-secondary));
}
</style> 
