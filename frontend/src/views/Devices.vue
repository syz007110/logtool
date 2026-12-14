<template>
  <div class="devices-container">
    <!-- 统一卡片：包含tabs、操作栏和列表 -->
    <el-card class="main-card">
      <el-tabs v-model="mainTab" class="main-tabs">
        <el-tab-pane :label="$t('devices.tabDevicesList')" name="devices">
          <!-- 操作栏 -->
          <div class="action-bar">
            <div class="search-section">
              <el-input v-model="search" :placeholder="$t('devices.searchPlaceholder')" style="width: 300px" clearable @input="handleSearch" />
              <el-select v-model="deviceSeriesFilterId" :placeholder="$t('devices.deviceSeries')" clearable style="width: 160px; margin-left: 8px;" @change="handleDeviceSeriesFilterChange">
                <el-option
                  v-for="item in deviceSeriesOptions"
                  :key="item.id"
                  :label="getSeriesDisplayName(item)"
                  :value="item.id"
                />
              </el-select>
              <el-select v-model="countryCode" :placeholder="$t('devices.country')" clearable filterable style="width: 140px; margin-left: 8px;" @change="onCountryChange">
                <el-option
                  v-for="item in countryOptions"
                  :key="item.code"
                  :label="getCountryOptionLabel(item)"
                  :value="item.code"
                />
              </el-select>
              <el-select
                v-model="regionCode"
                :placeholder="countryCode ? $t('devices.regionPlaceholder') : $t('devices.regionPlaceholderFirstCountry')"
                clearable
                filterable
                style="width: 180px; margin-left: 8px;"
                :disabled="!countryCode"
                @change="onRegionChange"
              >
                <el-option v-for="item in regionOptions" :key="item.code" :label="item.name || item.nameEn || item.code" :value="item.code" />
              </el-select>
              <el-select
                v-model="hospitalId"
                filterable
                remote
                clearable
                reserve-keyword
                :remote-method="remoteSearchHospitalsForFilter"
                :placeholder="hospitalFilterPlaceholder"
                :disabled="!countryCode"
                :loading="hospitalFilterLoading"
                :no-data-text="hospitalFilterNoDataText"
                style="width: 220px; margin-left: 8px;"
                @change="handleSearch"
              >
                <el-option v-for="item in hospitalFilterOptions" :key="item.id" :label="formatHospitalDisplayName(item)" :value="item.id" />
              </el-select>
            </div>
            <div class="action-section">
              <DeviceKeyLookup v-if="hasDeviceReadPermission" />
              <el-button v-if="$store.getters['auth/hasPermission']('device:create')" type="primary" @click="openEdit()">{{ $t('devices.addDevice') }}</el-button>
            </div>
          </div>

          <!-- 设备列表 - 固定表头 -->
          <div class="table-container">
            <el-table :data="devices" v-loading="loading" :height="tableHeight" style="width: 100%">
        <el-table-column prop="deviceNumber" :label="$t('shared.deviceId')" min-width="120" />
        <el-table-column prop="deviceModel" :label="$t('devices.deviceModel')" min-width="110" />
        <el-table-column :label="$t('devices.deviceSeries')" min-width="140">
          <template #default="{ row }">{{ getSeriesLabel(row.seriesCode, row.seriesNameZh, row.seriesNameEn) || '-' }}</template>
        </el-table-column>
        <el-table-column prop="hospitalCode" :label="$t('devices.hospitalCode')" min-width="130" />
        <el-table-column prop="hospitalName" :label="$t('devices.hospital')" min-width="160">
          <template #default="{ row }">
            <span v-if="row.hospitalName">{{ maskHospitalName(row.hospitalName, hasDeviceReadPermission) }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="countryCode" :label="$t('devices.country')" width="80" />
        <el-table-column :label="$t('devices.region')" min-width="100">
          <template #default="{ row }">{{ row.regionName || row.regionCode || '-' }}</template>
        </el-table-column>
        <el-table-column :label="$t('shared.operation')" width="140" align="left" fixed="right" v-if="$store.getters['auth/hasPermission']('device:update') || $store.getters['auth/hasPermission']('device:delete')">
          <template #default="{ row }">
            <div class="operation-buttons">
              <el-button
                text
                size="small"
                @click="openEdit(row)"
                v-if="$store.getters['auth/hasPermission']('device:update')"
                :aria-label="$t('shared.edit')"
                :title="$t('shared.edit')"
              >
                {{ $t('shared.edit') }}
              </el-button>
              <el-button
                text
                size="small"
                class="btn-danger-text"
                @click="onDelete(row)"
                v-if="$store.getters['auth/hasPermission']('device:delete')"
                :aria-label="$t('shared.delete')"
                :title="$t('shared.delete')"
              >
                {{ $t('shared.delete') }}
              </el-button>
            </div>
          </template>
        </el-table-column>
      </el-table>
          </div>

          <!-- 分页 -->
          <div class="pagination-wrapper">
            <el-pagination
              v-model:current-page="page"
              v-model:page-size="limit"
              :total="total"
              :page-sizes="[10,20,50,100]"
              layout="total, sizes, prev, pager, next, jumper"
              @size-change="handleDeviceSizeChange"
              @current-change="handleDeviceCurrentChange"
            />
          </div>
        </el-tab-pane>

        <el-tab-pane :label="$t('devices.tabModels')" name="models">
          <!-- 操作栏 -->
          <div class="action-bar">
            <div class="search-section">
              <el-input v-model="modelSearch" :placeholder="$t('devices.modelSearchPlaceholder')" style="width: 300px" clearable @input="handleModelSearch" />
              <el-select v-model="modelSeriesFilterId" :placeholder="$t('devices.deviceSeries')" clearable style="width: 160px; margin-left: 8px;" @change="handleModelSeriesFilterChange">
                <el-option
                  v-for="item in deviceSeriesOptions"
                  :key="item.id"
                  :label="getSeriesDisplayName(item)"
                  :value="item.id"
                />
              </el-select>
            </div>
            <div class="action-section" v-if="$store.getters['auth/hasPermission']('device:create')">
              <el-button type="primary" @click="openModelCreate">{{ $t('devices.addModel') }}</el-button>
            </div>
          </div>

          <!-- 设备型号列表 - 固定表头 -->
          <div class="table-container">
            <el-table v-loading="modelsLoading" :data="deviceModels" :height="tableHeight" style="width: 100%">
            <el-table-column prop="name" :label="$t('devices.deviceModel')" min-width="180" />
            <el-table-column :label="$t('devices.deviceSeries')" min-width="160">
              <template #default="{ row }">{{ getSeriesLabel(row.series?.code, row.series?.nameZh, row.series?.nameEn) || '-' }}</template>
            </el-table-column>
            <el-table-column :label="$t('devices.status')" width="100">
              <template #default="{ row }">
                <el-tag :type="row.active ? 'success' : 'info'" size="small">{{ row.active ? $t('devices.enabled') : $t('devices.disabled') }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="createdAt" :label="$t('devices.createdAt')" min-width="160">
              <template #default="{ row }">
                {{ formatDate(row.createdAt) }}
              </template>
            </el-table-column>
            <el-table-column prop="updatedAt" :label="$t('devices.updatedAt')" min-width="180">
              <template #default="{ row }">
                {{ formatDate(row.updatedAt) }}
              </template>
            </el-table-column>
            <el-table-column :label="$t('shared.operation')" min-width="220" v-if="$store.getters['auth/hasPermission']('device:update') || $store.getters['auth/hasPermission']('device:delete')">
              <template #default="{ row }">
                <div class="operation-buttons">
                  <el-button size="small" text @click="onToggleModelStatus(row)" v-if="$store.getters['auth/hasPermission']('device:update')">
                    {{ row.active ? $t('devices.disable') : $t('devices.enable') }}
                  </el-button>
                  <el-button size="small" text @click="onDeleteModel(row)" v-if="$store.getters['auth/hasPermission']('device:delete')" style="color: var(--el-color-danger);">{{ $t('shared.delete') }}</el-button>
                </div>
              </template>
            </el-table-column>
          </el-table>
          </div>

          <!-- 分页 -->
          <div class="pagination-wrapper">
            <el-pagination
              v-model:current-page="modelPage"
              v-model:page-size="modelLimit"
              :total="modelTotal"
              :page-sizes="[10,20,50,100]"
              layout="total, sizes, prev, pager, next, jumper"
              @size-change="handleModelSizeChange"
              @current-change="handleModelCurrentChange"
            />
          </div>
        </el-tab-pane>

        <el-tab-pane :label="$t('devices.tabHospitals')" name="hospitals">
          <div class="action-bar">
            <div class="search-section">
              <el-input v-model="hospitalSearch" :placeholder="$t('devices.searchHospitalPlaceholder')" style="width: 300px" clearable @input="handleHospitalSearch" />
              <el-select v-model="hospitalCountryCode" :placeholder="$t('devices.country')" clearable filterable style="width: 140px; margin-left: 8px;">
                <el-option
                  v-for="item in countryOptions"
                  :key="item.code"
                  :label="getCountryOptionLabel(item)"
                  :value="item.code"
                />
              </el-select>
              <el-select
                v-model="hospitalRegionCode"
                :placeholder="hospitalCountryCode ? $t('devices.regionPlaceholder') : $t('devices.regionPlaceholderFirstCountry')"
                clearable
                filterable
                style="width: 180px; margin-left: 8px;"
                :disabled="!hospitalCountryCode"
                @change="handleHospitalSearch"
              >
                <el-option v-for="item in hospitalRegionOptions" :key="item.code" :label="item.name || item.nameEn || item.code" :value="item.code" />
              </el-select>
            </div>
            <div class="action-section" v-if="$store.getters['auth/hasPermission']('device:create')">
              <el-button type="primary" @click="openHospitalEdit()">{{ $t('devices.addHospital') }}</el-button>
            </div>
          </div>

          <div class="table-container">
            <el-table v-loading="hospitalsLoading" :data="hospitals" :height="tableHeight" style="width: 100%">
              <el-table-column prop="code" :label="$t('devices.hospitalCode')" width="180" />
              <el-table-column :label="$t('devices.hospitalName')" min-width="260">
                <template #default="{ row }">{{ formatHospitalDisplayName(row) }}</template>
              </el-table-column>
              <el-table-column prop="countryCode" :label="$t('devices.country')" width="100" />
              <el-table-column :label="$t('devices.region')" min-width="160">
                <template #default="{ row }">{{ row.region?.name || row.regionCode || '-' }}</template>
              </el-table-column>
              <el-table-column :label="$t('devices.status')" width="100">
                <template #default="{ row }">
                  <el-tag :type="row.active ? 'success' : 'info'" size="small">{{ row.active ? $t('devices.enabled') : $t('devices.disabled') }}</el-tag>
                </template>
              </el-table-column>
              <el-table-column :label="$t('shared.operation')" width="180" v-if="$store.getters['auth/hasPermission']('device:update') || $store.getters['auth/hasPermission']('device:delete')">
                <template #default="{ row }">
                  <el-button v-if="canEdit" size="small" text @click="openHospitalEdit(row)">{{ $t('shared.edit') }}</el-button>
                  <el-button v-if="canEdit" size="small" text :disabled="savingHospitalStatus" @click="onToggleHospitalStatus(row)">
                    {{ row.active ? $t('devices.disable') : $t('devices.enable') }}
                  </el-button>
                  <el-button size="small" text style="color: var(--el-color-danger)" @click="onDeleteHospital(row)" v-if="$store.getters['auth/hasPermission']('device:delete')">{{ $t('shared.delete') }}</el-button>
                </template>
              </el-table-column>
            </el-table>
          </div>

          <div class="pagination-wrapper">
            <el-pagination
              v-model:current-page="hospitalPage"
              v-model:page-size="hospitalLimit"
              :total="hospitalTotal"
              :page-sizes="[10,20,50,100]"
              layout="total, sizes, prev, pager, next, jumper"
              @size-change="handleHospitalSizeChange"
              @current-change="handleHospitalCurrentChange"
            />
          </div>
        </el-tab-pane>
      </el-tabs>
    </el-card>

    <el-dialog v-model="showEdit" :title="editing ? $t('devices.editDevice') : $t('devices.addDevice')" width="800px" class="app-dialog management-dialog" align-center>
      <el-tabs v-model="activeTab" v-if="editing">
        <el-tab-pane :label="$t('devices.tabBasicInfo')" name="basic">
          <el-form :model="form" label-width="110px">
            <el-form-item :label="$t('shared.deviceId')">
              <el-input :model-value="editing.deviceNumber" readonly />
            </el-form-item>
            <el-row :gutter="12">
              <el-col :span="12">
                <el-form-item :label="$t('devices.deviceSeries')">
                  <el-input :model-value="getSeriesLabel(editing.seriesCode, editing.seriesNameZh, editing.seriesNameEn) || ''" readonly />
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item :label="$t('devices.deviceModel')">
                  <el-input :model-value="editing.deviceModel || ''" readonly />
                </el-form-item>
              </el-col>
            </el-row>
            <el-form-item :label="$t('devices.hospital')" prop="hospitalId">
              <el-select
                v-model="form.hospitalId"
                filterable
                remote
                clearable
                reserve-keyword
                :remote-method="remoteSearchHospitals"
                :loading="hospitalOptionsLoading"
                :placeholder="$t('devices.selectHospitalOptional')"
                style="width: 100%"
              >
                <el-option
                  v-for="item in deviceHospitalOptions"
                  :key="item.id"
                  :label="formatHospitalDisplayName(item)"
                  :value="item.id"
                  :disabled="item.active === false"
                />
              </el-select>
            </el-form-item>
            <el-form-item :label="$t('devices.country')">
              <el-input :model-value="selectedHospitalCountryLabel" disabled :placeholder="$t('devices.countryFromHospitalHint')" />
            </el-form-item>
            <el-form-item :label="$t('devices.region')">
              <el-input :model-value="selectedHospitalRegionLabel" disabled :placeholder="$t('devices.regionFromHospitalHint')" />
            </el-form-item>
          </el-form>
        </el-tab-pane>
        <el-tab-pane :label="$t('devices.tabKeys')" name="keys" :disabled="!editing?.id">
          <div class="keys-management">
            <div class="keys-header">
              <span class="keys-title">{{ $t('devices.keysTitle') }}</span>
            </div>
            <el-table :data="editableKeys" v-loading="keysLoading" style="width: 100%" border>
              <el-table-column prop="key_value" :label="$t('devices.keyValue')" width="160">
                <template #default="{ row }">
                  <el-input
                    v-if="row.editing"
                    v-model="row.key_value"
                    type="password" autocomplete="off"
                    :placeholder="row.id ? $t('devices.keepStoredKey') : $t('devices.keyExample')"
                    size="small"
                    :class="{ 'error-input': row.errors?.key_value }"
                  />
                  <code v-else>{{ row.maskedKey }}</code>
                  <div v-if="row.errors?.key_value" class="error-message">{{ row.errors.key_value }}</div>
                </template>
              </el-table-column>
              <el-table-column prop="valid_from_date" :label="$t('devices.validFrom')" width="180">
                <template #default="{ row }">
                  <el-date-picker
                    v-if="row.editing"
                    v-model="row.valid_from_date"
                    type="datetime"
                    :placeholder="$t('devices.selectDateTime')"
                    format="YYYY-MM-DD HH:00"
                    value-format="YYYY-MM-DD HH:00:00"
                    :default-time="new Date(2000, 0, 1, 0, 0, 0)"
                    size="small"
                    style="width: 100%"
                  />
                  <span v-else>{{ formatKeyDateTime(row.valid_from_date) }}</span>
                  <div v-if="row.errors?.valid_from_date" class="error-message">{{ row.errors.valid_from_date }}</div>
                </template>
              </el-table-column>
              <el-table-column prop="valid_to_date" :label="$t('devices.validTo')" width="180">
                <template #default="{ row }">
                  <el-date-picker
                    v-if="row.editing"
                    v-model="row.valid_to_date"
                    type="datetime"
                    :placeholder="$t('devices.validToPlaceholder')"
                    format="YYYY-MM-DD HH:00"
                    value-format="YYYY-MM-DD HH:00:00"
                    :default-time="new Date(2000, 0, 1, 0, 0, 0)"
                    size="small"
                    style="width: 100%"
                    clearable
                  />
                  <template v-else>
                    <span v-if="row.valid_to_date">{{ formatKeyDateTime(row.valid_to_date) }}</span>
                    <el-tag v-else type="success" size="small">{{ $t('devices.permanentValid') }}</el-tag>
                  </template>
                  <div v-if="row.errors?.valid_to_date" class="error-message">{{ row.errors.valid_to_date }}</div>
                </template>
              </el-table-column>
              <el-table-column prop="description" :label="$t('devices.description')" min-width="150">
                <template #default="{ row }">
                  <el-input
                    v-if="row.editing"
                    v-model="row.description"
                    :placeholder="$t('devices.keyDescriptionPlaceholder')"
                    size="small"
                  />
                  <span v-else>{{ row.description || '-' }}</span>
                </template>
              </el-table-column>
              <el-table-column :label="$t('shared.operation')" width="150" fixed="right">
                <template #default="{ row, $index }">
                  <template v-if="row.editing">
                    <el-button size="small" type="primary" :loading="savingKey" @click="saveKeyRow(row)">{{ $t('shared.save') }}</el-button>
                    <el-button size="small" @click="cancelEditKey(row, $index)">{{ $t('shared.cancel') }}</el-button>
                  </template>
                  <template v-else>
                    <el-button size="small" text @click="editKeyRow(row)">{{ $t('shared.edit') }}</el-button>
                    <el-button size="small" text @click="deleteKey(row)" style="color: var(--el-color-danger);">{{ $t('shared.delete') }}</el-button>
                  </template>
                </template>
              </el-table-column>
            </el-table>
            <el-pagination v-if="keyTotal > 20" v-model:current-page="keyPage" :page-size="20" :total="keyTotal"
              layout="prev, pager, next" @current-change="loadDeviceKeys(editing.id)" />
            <div class="add-key-row" v-if="editing">
              <el-button type="primary" plain @click="addNewKeyRow" :disabled="hasNewKeyRow">
                <el-icon><Plus /></el-icon>
                {{ $t('devices.addKey') }}
              </el-button>
            </div>
            <div v-if="editableKeys.length === 0 && !keysLoading" class="empty-keys">
              <el-empty :description="$t('devices.emptyKeys')" :image-size="100" />
            </div>
          </div>
        </el-tab-pane>
      </el-tabs>
      <el-form v-else :model="form" label-width="110px" :rules="rules" ref="formRef">
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item :label="$t('devices.deviceSeries')" prop="seriesId">
              <el-select v-model="form.seriesId" style="width: 100%" :placeholder="$t('devices.selectDeviceSeries')" @change="onDeviceSeriesChange">
                <el-option
                  v-for="item in deviceSeriesOptions"
                  :key="item.id"
                  :label="getSeriesDisplayName(item)"
                  :value="item.id"
                />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item :label="$t('devices.deviceModel')" prop="deviceModelId">
              <el-select
                v-model="form.deviceModelId"
                filterable remote clearable
                :remote-method="loadDeviceModelOptions"
                :loading="deviceModelOptionsLoading"
                :placeholder="$t('devices.rules.modelRequired')"
                style="width: 100%"
                @change="onDeviceModelChange"
              >
                <el-option
                  v-for="item in filteredDeviceModelOptions"
                  :key="item.id"
                  :label="formatDeviceModelOption(item)"
                  :value="item.id"
                />
              </el-select>
            </el-form-item>
          </el-col>
        </el-row>
        <el-form-item :label="$t('devices.deviceNumberPart')" prop="number">
          <el-input v-model.trim="form.number" inputmode="numeric">
            <template v-if="deviceNumberPrefix" #prepend>{{ deviceNumberPrefix }}</template>
          </el-input>
        </el-form-item>
        <el-form-item :label="$t('devices.deviceNumberSuffix')">
          <el-select
            v-model="form.suffixCode"
            :empty-values="[null, undefined]"
            :disabled="!deviceNumberSuffixCodes.length"
            :placeholder="deviceNumberSuffixesLoading ? $t('shared.loading') : $t('shared.noData')"
          >
            <el-option
              v-for="code in deviceNumberSuffixCodes"
              :key="code"
              :label="$t(`devices.deviceNumberSuffixOptions.${code || 'none'}`, code)"
              :value="code"
            />
          </el-select>
          <el-button
            v-if="!deviceNumberSuffixesLoading && !deviceNumberSuffixCodes.length"
            type="primary" link @click="loadDeviceNumberSuffixes"
          >{{ $t('shared.retry') }}</el-button>
        </el-form-item>
        <el-form-item :label="$t('shared.deviceId')">
          <el-input :model-value="deviceNumberPreview" readonly />
        </el-form-item>
        <el-form-item :label="$t('devices.hospital')" prop="hospitalId">
          <el-select
            v-model="form.hospitalId"
            filterable
            remote
            clearable
            reserve-keyword
            :remote-method="remoteSearchHospitals"
            :loading="hospitalOptionsLoading"
            :placeholder="$t('devices.selectHospitalOptional')"
            style="width: 100%"
          >
            <el-option v-for="item in hospitalOptions" :key="item.id" :label="formatHospitalDisplayName(item)" :value="item.id" />
          </el-select>
        </el-form-item>
        <el-form-item :label="$t('devices.country')">
          <el-input :model-value="selectedHospitalCountryLabel" disabled :placeholder="$t('devices.countryFromHospitalHint')" />
        </el-form-item>
        <el-form-item :label="$t('devices.region')">
          <el-input :model-value="selectedHospitalRegionLabel" disabled :placeholder="$t('devices.regionFromHospitalHint')" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button type="default" @click="showEdit=false">{{ $t('shared.cancel') }}</el-button>
        <el-button
          v-if="activeTab === 'basic' || !editing"
          type="primary" :loading="saving" :disabled="!editing && !deviceNumberSuffixCodes.length" @click="save"
        >{{ $t('shared.save') }}</el-button>
      </template>
    </el-dialog>

    <!-- 设备型号编辑对话框 -->
    <el-dialog v-model="showModelEdit" :title="$t('devices.modelDialogAdd')" width="500px" class="app-dialog management-dialog" align-center>
      <el-form :model="modelForm" label-width="100px" ref="modelFormRef">
        <el-form-item :label="$t('devices.deviceSeries')" prop="seriesId" :rules="[{ required: true, message: t('devices.rules.seriesRequired'), trigger: 'change' }]">
          <el-select v-model="modelForm.seriesId" style="width: 100%" clearable :placeholder="$t('devices.selectDeviceSeries')">
            <el-option
              v-for="item in deviceSeriesOptions"
              :key="item.id"
              :label="getSeriesDisplayName(item)"
              :value="item.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item :label="$t('devices.deviceModel')" prop="name" :rules="[{ required: true, message: t('devices.rules.modelRequired'), trigger: 'blur' }]">
          <el-input v-model.trim="modelForm.name" :placeholder="$t('devices.modelPlaceholder')" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button type="default" @click="showModelEdit=false">{{ $t('shared.cancel') }}</el-button>
        <el-button type="primary" :loading="savingModel" @click="saveModel">{{ $t('shared.save') }}</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="showHospitalEdit" :title="editingHospital ? $t('devices.hospitalDialogEdit') : $t('devices.hospitalDialogAdd')" width="560px" class="app-dialog management-dialog" align-center>
      <el-form ref="hospitalFormRef" :model="hospitalForm" label-width="100px">
        <el-form-item v-if="editingHospital" :label="$t('devices.hospitalCode')">
          <el-input :model-value="editingHospital.code" readonly />
        </el-form-item>
        <el-form-item :label="$t('devices.hospitalName')" prop="name" :rules="[{ required: true, message: t('devices.hospitalNameRequired'), trigger: 'blur' }]">
          <el-input v-if="editingHospital" v-model.trim="hospitalForm.name" maxlength="255" />
          <el-autocomplete
            v-else
            :key="hospitalForm.regionId"
            v-model="hospitalForm.name"
            :fetch-suggestions="suggestHospitalName"
            :trigger-on-focus="false"
            :disabled="!hospitalForm.regionId"
            maxlength="255"
            style="width: 100%"
          >
            <template #default="{ item }">{{ formatHospitalDisplayName(item) }} ({{ item.code }})</template>
          </el-autocomplete>
        </el-form-item>
        <el-form-item :label="$t('devices.country')" prop="countryCode" :rules="[{ required: true, message: t('devices.rules.countryRequired'), trigger: 'change' }]">
          <el-input v-if="editingHospital" :model-value="editingHospital.country?.name || editingHospital.countryCode" readonly />
          <el-select v-else v-model="hospitalForm.countryCode" :placeholder="$t('devices.selectCountry')" filterable style="width: 100%" @change="onHospitalFormCountryChange">
            <el-option
              v-for="item in countryOptions"
              :key="item.code"
              :label="getCountryOptionLabel(item)"
              :value="item.code"
            />
          </el-select>
        </el-form-item>
        <el-form-item :label="$t('devices.region')" prop="regionId" :rules="hospitalRegionRules">
          <el-input v-if="editingHospital" :model-value="editingHospital.region?.name || editingHospital.regionCode" readonly />
          <el-select
            v-else
            v-model="hospitalForm.regionId"
            filterable
            :placeholder="$t('devices.selectRegion')"
            style="width: 100%"
            :disabled="!hospitalForm.countryCode"
            :loading="hospitalFormRegionsLoading"
          >
            <el-option v-for="item in hospitalFormRegionOptions" :key="item.id" :label="item.name || item.nameEn || item.code" :value="item.id" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showHospitalEdit=false">{{ $t('shared.cancel') }}</el-button>
        <el-button type="primary" :loading="savingHospital" :disabled="hospitalFormRegionsLoading" @click="saveHospital">{{ $t('shared.save') }}</el-button>
      </template>
    </el-dialog>

  </div>
  
</template>

<script>
import { ref, reactive, computed, onMounted, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useDeleteConfirm } from '@/composables/useDeleteConfirm'
import { Plus } from '@element-plus/icons-vue'
import { useI18n } from 'vue-i18n'
import DeviceKeyLookup from '@/components/DeviceKeyLookup.vue'
import { DEVICE_KEY_FORMAT, keyRowCommand } from '@/utils/deviceKey.mjs'
import api from '../api'
import { useStore } from 'vuex'
import { maskHospitalName } from '../utils/maskSensitiveData'
import { getTableHeight } from '@/utils/tableHeight'
import { notifyApiError } from '@/utils/apiError'

export default {
  name: 'Devices',
  components: {
    Plus, DeviceKeyLookup
  },
  setup() {
    const { t, locale } = useI18n()
    const store = useStore()
    const canEdit = computed(() => {
      return store.getters['auth/hasPermission']('device:update')
    })
    const hasDeviceReadPermission = computed(() => {
      return store.getters['auth/hasPermission']('device:read')
    })

    // 表格高度计算（固定表头）
    const tableHeight = computed(() => {
      return getTableHeight('configSubPage') // 使用 configSubPage 因为页面有 tabs
    })

    const mainTab = ref('devices')
    const loading = ref(false)
    const saving = ref(false)
    const devices = ref([])
    const total = ref(0)
    const page = ref(1)
    const limit = ref(20)
    const search = ref('')
    const deviceSeriesFilterId = ref(null)
    const countryCode = ref('')
    const regionCode = ref('')
    const hospitalId = ref(null)
    const countryOptions = ref([])
    const regionOptions = ref([])
    const hospitalFilterOptions = ref([])
    const hospitalFilterLoading = ref(false)
    const hospitalOptions = ref([])
    const hospitalOptionsLoading = ref(false)
    let hospitalOptionsSequence = 0
    const hospitalSearchMinLength = 2
    let searchTimer = null
    
    let devicesLoadSequence = 0

    // 设备型号相关
    const deviceModels = ref([])
    const deviceModelOptions = ref([])
    const deviceModelOptionsLoading = ref(false)
    let deviceModelOptionsSequence = 0
    const modelsLoading = ref(false)
    const modelPage = ref(1)
    const modelLimit = ref(20)
    const modelTotal = ref(0)
    const modelSearch = ref('')
    const modelSeriesFilterId = ref(null)
    let modelSearchTimer = null
    const showModelEdit = ref(false)
    const savingModel = ref(false)
    const modelFormRef = ref(null)
    const deviceSeriesOptions = ref([])
    const modelForm = reactive({ name: '', seriesId: null })

    const getSeriesLabel = (code, nameZh, nameEn) => {
      return locale.value.startsWith('en') ? (nameEn || nameZh || code) : (nameZh || nameEn || code)
    }
    const getSeriesDisplayName = (series) => getSeriesLabel(series.code, series.nameZh, series.nameEn)

    const showEdit = ref(false)
    const activeTab = ref('basic')
    const editing = ref(null)
    const formRef = ref(null)
    const deviceNumberSuffixCodes = ref([])
    const deviceNumberSuffixesLoading = ref(false)
    const form = reactive({
      number: '',
      suffixCode: null,
      seriesId: null,
      deviceModelId: null,
      hospitalId: null
    })

    const filteredDeviceModelOptions = computed(() => {
      return deviceModelOptions.value.filter(item => !form.seriesId || item.seriesId === form.seriesId)
    })
    const selectedFormDeviceModel = computed(() => (
      deviceModelOptions.value.find(item => Number(item.id) === Number(form.deviceModelId)) || null
    ))
    const deviceNumberDigits = computed(() => selectedFormDeviceModel.value?.numberDigits ?? 3)
    const deviceNumberPrefix = computed(() => {
      const modelName = selectedFormDeviceModel.value?.name
      return modelName ? `${modelName}-` : ''
    })
    const validNumberPart = (value) => /^[0-9]+$/.test(value) && value.length <= deviceNumberDigits.value && Number(value) > 0
    const deviceNumberPreview = computed(() => {
      const number = form.number.trim()
      if (!deviceNumberPrefix.value || !validNumberPart(number)) return ''
      const suffix = form.suffixCode ? `-${form.suffixCode}` : ''
      return `${deviceNumberPrefix.value}${number.padStart(deviceNumberDigits.value, '0')}${suffix}`
    })
    const formatDeviceModelOption = (item) => {
      const seriesName = getSeriesLabel(item.series?.code, item.series?.nameZh, item.series?.nameEn)
      return form.seriesId || !seriesName ? item.name : `${item.name} (${seriesName})`
    }

    // 医院管理
    const hospitals = ref([])
    const hospitalsLoading = ref(false)
    const hospitalPage = ref(1)
    const hospitalLimit = ref(20)
    const hospitalTotal = ref(0)
    const hospitalSearch = ref('')
    const hospitalCountryCode = ref('')
    const hospitalRegionCode = ref('')
    const hospitalRegionOptions = ref([])
    let hospitalSearchTimer = null

    const showHospitalEdit = ref(false)
    const savingHospital = ref(false)
    const editingHospital = ref(null)
    const hospitalFormRef = ref(null)
    const hospitalFormRegionOptions = ref([])
    const hospitalFormRegionsLoading = ref(false)
    const savingHospitalStatus = ref(false)
    const hospitalForm = reactive({ name: '', countryCode: '', regionId: null })
    let hospitalFormRegionSequence = 0

    // 密钥管理相关
    const editableKeys = ref([])
    const keysLoading = ref(false)
    const savingKey = ref(false)
    const keyPage = ref(1)
    const keyTotal = ref(0)
    let keyLoadSequence = 0
    watch(showEdit, open => {
      if (!open) {
        keyLoadSequence++
        editableKeys.value = []
      }
    })

    const rules = computed(() => ({
      number: [{
        required: true,
        validator: (_, value, callback) => {
          if (validNumberPart(String(value ?? '').trim())) callback()
          else callback(new Error(t('devices.rules.deviceNumberPattern', { digits: deviceNumberDigits.value })))
        },
        trigger: 'blur'
      }],
      seriesId: [
        { required: true, message: t('devices.rules.seriesRequired'), trigger: 'change' }
      ],
      deviceModelId: [
        { required: true, message: t('devices.rules.modelRequired'), trigger: 'change' }
      ]
    }))
    const hospitalRegionRules = computed(() => {
      if (editingHospital.value || !hospitalForm.countryCode) return []
      return [{ required: true, message: t('devices.regionPlaceholder'), trigger: 'change' }]
    })

    const formatHospitalDisplayName = (hospital) => {
      return hospital.active === false ? hospital.name + t('devices.hospitalNameDisabledSuffix') : hospital.name
    }

    const parseKeyDateTime = (value) => {
      if (!value) return null
      const d = new Date(String(value).replace(' ', 'T'))
      return Number.isNaN(d.getTime()) ? null : d
    }

    const formatKeyDateTime = (value) => {
      const d = parseKeyDateTime(value)
      if (!d) return value || ''
      const pad = (n) => String(n).padStart(2, '0')
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:00`
    }

    const rangesOverlap = (fromA, toA, fromB, toB) => {
      const a0 = parseKeyDateTime(fromA)?.getTime()
      const b0 = parseKeyDateTime(fromB)?.getTime()
      if (a0 == null || b0 == null) return false
      const a1 = toA ? (parseKeyDateTime(toA)?.getTime() ?? Number.POSITIVE_INFINITY) : Number.POSITIVE_INFINITY
      const b1 = toB ? (parseKeyDateTime(toB)?.getTime() ?? Number.POSITIVE_INFINITY) : Number.POSITIVE_INFINITY
      return a0 < b1 && b0 < a1
    }

    // 验证密钥行数据
    const validateKeyRow = (row) => {
      const errors = {}
      const key = row.key_value.trim()
      if (!row.id && !key) {
        errors.key_value = t('devices.rules.keyValueRequired')
      } else if (key && !DEVICE_KEY_FORMAT.test(key)) {
        errors.key_value = t('devices.rules.deviceKeyMac')
      }
      if (!row.valid_from_date) {
        errors.valid_from_date = t('devices.rules.validFromRequired')
      }
      const from = parseKeyDateTime(row.valid_from_date)
      const to = row.valid_to_date ? parseKeyDateTime(row.valid_to_date) : null
      if (row.valid_to_date && !to) {
        errors.valid_to_date = t('devices.rules.validToInvalid')
      }
      if (from && to && from.getTime() >= to.getTime()) {
        errors.valid_to_date = t('devices.rules.validRangeOrder')
      }
      if (from) {
        const overlapped = editableKeys.value.some((other) => {
          if (other === row) return false
          if (!other.valid_from_date) return false
          return rangesOverlap(row.valid_from_date, row.valid_to_date || null, other.valid_from_date, other.valid_to_date || null)
        })
        if (overlapped) {
          errors.valid_from_date = t('devices.rules.validRangeOverlap')
        }
      }
      return errors
    }

    const loadDevices = async () => {
      if (search.value.trim().length === 1) return
      const sequence = ++devicesLoadSequence
      loading.value = true
      try {
        const res = await api.devices.getList({
          page: page.value,
          limit: limit.value,
          search: search.value,
          seriesId: deviceSeriesFilterId.value || undefined,
          countryCode: countryCode.value || undefined,
          regionCode: regionCode.value || undefined,
          hospitalId: hospitalId.value || undefined
        })
        if (sequence !== devicesLoadSequence) return
        devices.value = res.data.devices || []
        total.value = res.data.total || 0
      } catch (error) {
        if (sequence === devicesLoadSequence) notifyApiError(error, t('devices.messages.loadFailed'))
      } finally {
        if (sequence === devicesLoadSequence) loading.value = false
      }
    }

    const getCountryOptionLabel = (item) => {
      if (!item) return ''
      const name = String(item.name || item.nameEn || '').trim()
      const code = String(item.code || '').trim()
      if (name && code && name.toUpperCase() !== code.toUpperCase()) {
        return `${name} (${code})`
      }
      return name || code
    }

    const loadCountryOptions = async () => {
      try {
        const res = await api.geo.getCountries()
        countryOptions.value = res.data.items
      } catch (error) {
        console.warn('加载国家字典失败:', error?.message || error)
      }
    }

    const loadRegionOptions = async (country) => {
      if (!country) {
        regionOptions.value = []
        return
      }
      try {
        const res = await api.geo.getRegions({ countryCode: country })
        if (country === countryCode.value) regionOptions.value = res.data.items
      } catch (error) {
        console.warn('加载区域字典失败:', error?.message || error)
      }
    }

    const hospitalFilterPlaceholder = computed(() => {
      if (!countryCode.value) {
        return t('devices.filterHospitalSelectCountry')
      }
      return t('devices.filterHospitalMinChars', { min: hospitalSearchMinLength })
    })

    const hospitalFilterNoDataText = computed(() => {
      if (!countryCode.value) {
        return t('devices.filterHospitalSelectCountry')
      }
      return t('devices.filterHospitalMinCharsNoData', { min: hospitalSearchMinLength })
    })

    let hospitalFilterSequence = 0
    const remoteSearchHospitalsForFilter = async (keyword = '') => {
      const sequence = ++hospitalFilterSequence
      const country = countryCode.value
      const region = regionCode.value
      const query = keyword.trim()
      if (!country || query.length < hospitalSearchMinLength) {
        hospitalFilterOptions.value = []
        hospitalFilterLoading.value = false
        return
      }
      hospitalFilterLoading.value = true
      try {
        const regionId = regionOptions.value.find(item => item.code === region)?.id
        const { data } = await api.hospitals.suggest({ query, countryCode: country, regionId })
        if (sequence === hospitalFilterSequence && country === countryCode.value && region === regionCode.value) {
          hospitalFilterOptions.value = data.items
        }
      } catch (error) {
        if (sequence === hospitalFilterSequence) notifyApiError(error, t('devices.messages.loadHospitalsFailed'))
      } finally {
        if (sequence === hospitalFilterSequence) hospitalFilterLoading.value = false
      }
    }

    const remoteSearchHospitals = async (keyword = '') => {
      const sequence = ++hospitalOptionsSequence
      const query = keyword.trim()
      if (query.length < hospitalSearchMinLength) {
        hospitalOptionsLoading.value = false
        hospitalOptions.value = hospitalOptions.value.filter(item => item.id === form.hospitalId)
        return
      }
      hospitalOptionsLoading.value = true
      try {
        const { data } = await api.hospitals.suggest({ query })
        if (sequence !== hospitalOptionsSequence) return
        const selected = hospitalOptions.value.find(item => item.id === form.hospitalId)
        hospitalOptions.value = selected && !data.items.some(item => item.id === selected.id) ? [selected, ...data.items] : data.items
      } catch (error) {
        if (sequence === hospitalOptionsSequence) notifyApiError(error, t('devices.messages.loadHospitalsFailed'))
      } finally {
        if (sequence === hospitalOptionsSequence) hospitalOptionsLoading.value = false
      }
    }

    let hospitalNameSequence = 0
    const suggestHospitalName = async (keyword, callback) => {
      const sequence = ++hospitalNameSequence
      const query = keyword.trim()
      const { countryCode, regionId } = hospitalForm
      if (!regionId || query.length < hospitalSearchMinLength) {
        callback([])
        return
      }
      try {
        const { data } = await api.hospitals.suggest({ query, countryCode, regionId, activeOnly: false })
        if (sequence !== hospitalNameSequence) return
        const matchesCurrentForm = showHospitalEdit.value && !editingHospital.value
          && hospitalForm.countryCode === countryCode && hospitalForm.regionId === regionId
          && hospitalForm.name.trim() === query
        callback(matchesCurrentForm ? data.items.map(item => ({ ...item, value: item.name })) : [])
      } catch (error) {
        if (sequence === hospitalNameSequence) callback([])
      }
    }

    const deviceHospitalOptions = computed(() => {
      const device = editing.value
      if (!device?.hospitalId || hospitalOptions.value.some(item => item.id === device.hospitalId)) return hospitalOptions.value
      return [{
        id: device.hospitalId,
        name: device.hospitalName,
        countryCode: device.countryCode,
        regionCode: device.regionCode,
        region: { name: device.regionName }
      }, ...hospitalOptions.value]
    })
    const selectedHospital = computed(() => deviceHospitalOptions.value.find(item => item.id === form.hospitalId))
    const selectedHospitalCountryLabel = computed(() => {
      const code = selectedHospital.value?.countryCode
      const country = countryOptions.value.find(item => item.code === code)
      return country ? getCountryOptionLabel(country) : code || ''
    })
    const selectedHospitalRegionLabel = computed(() => selectedHospital.value?.region?.name || selectedHospital.value?.regionCode || '')

    const onCountryChange = (value) => {
      regionCode.value = ''
      regionOptions.value = []
      hospitalId.value = null
      hospitalFilterOptions.value = []
      loadRegionOptions(value)
      handleSearch()
    }

    const onRegionChange = () => {
      hospitalId.value = null
      hospitalFilterOptions.value = []
      handleSearch()
    }

    const handleDeviceSeriesFilterChange = () => {
      hospitalId.value = null
      hospitalFilterOptions.value = []
      page.value = 1
      loadDevices()
    }

    const handleSearch = () => {
      if (searchTimer) {
        clearTimeout(searchTimer)
      }
      searchTimer = setTimeout(() => {
        page.value = 1
        loadDevices()
      }, 300)
    }

    const handleDeviceSizeChange = (newSize) => {
      limit.value = newSize
      page.value = 1
      loadDevices()
    }

    const handleDeviceCurrentChange = (newPage) => {
      page.value = newPage
      loadDevices()
    }

    const loadDeviceNumberSuffixes = async () => {
      if (deviceNumberSuffixesLoading.value) return
      deviceNumberSuffixesLoading.value = true
      deviceNumberSuffixCodes.value = []
      try {
        const { data } = await api.devices.getNumberSuffixes()
        deviceNumberSuffixCodes.value = data.suffixCodes || []
        form.suffixCode = deviceNumberSuffixCodes.value[0] ?? null
      } catch (error) {
        notifyApiError(error, t('shared.messages.loadFailed'))
      } finally {
        deviceNumberSuffixesLoading.value = false
      }
    }

    const openEdit = (row) => {
      editing.value = row || null
      Object.assign(form, {
        number: '',
        suffixCode: null,
        seriesId: null,
        deviceModelId: null,
        hospitalId: row?.hospitalId ?? null
      })
      activeTab.value = 'basic'
      editableKeys.value = []
      hospitalOptions.value = []
      remoteSearchHospitals()
      if (row) {
        keyPage.value = 1
        keyTotal.value = 0
        loadDeviceKeys(row.id)
      } else {
        deviceModelOptions.value = []
        loadDeviceModelOptions()
        loadDeviceNumberSuffixes()
      }
      showEdit.value = true
    }

    // 加载设备密钥列表
    const loadDeviceKeys = async (deviceId) => {
      if (!deviceId) return
      const seq = ++keyLoadSequence
      keysLoading.value = true
      try {
        const { data } = await api.devices.getKeys(deviceId, { page: keyPage.value, limit: 20 })
        if (seq !== keyLoadSequence) return
        keyTotal.value = data.total
        editableKeys.value = data.keys.map(key => ({
          id: key.id, maskedKey: key.maskedKey, key_value: '',
          valid_from_date: key.validFrom, valid_to_date: key.validTo,
          description: key.description, priority: key.priority,
          editing: false,
          errors: {}
        }))
      } catch (error) {
        if (seq !== keyLoadSequence) return
        ElMessage.error(t('devices.messages.loadKeysFailed'))
        editableKeys.value = []
      } finally {
        if (seq === keyLoadSequence) keysLoading.value = false
      }
    }

    // 计算是否有新添加的行（正在编辑且没有id）
    const hasNewKeyRow = computed(() => {
      return editableKeys.value.some(row => row.editing && !row.id)
    })

    // 添加新密钥行
    const addNewKeyRow = () => {
      if (hasNewKeyRow.value) {
        ElMessage.warning(t('devices.messages.addKeyFirst'))
        return
      }
      const newRow = {
        id: null,
        key_value: '',
        valid_from_date: editableKeys.value.length === 0 ? '1970-01-01 00:00:00' : '',
        valid_to_date: null,
        priority: 0,
        description: '',
        is_default: false,
        editing: true,
        originalData: null,
        errors: {}
      }
      editableKeys.value.push(newRow)
    }

    // 编辑密钥行
    const editKeyRow = (row) => {
      if (hasNewKeyRow.value) {
        ElMessage.warning(t('devices.messages.addKeyFirst'))
        return
      }
      row.originalData = { ...row }
      row.editing = true
      row.valid_from_date = `${formatKeyDateTime(row.valid_from_date)}:00`
      if (row.valid_to_date) row.valid_to_date = `${formatKeyDateTime(row.valid_to_date)}:00`
      row.errors = {}
    }

    // 取消编辑
    const cancelEditKey = (row, index) => {
      if (row.id) {
        // 恢复原始数据
        Object.assign(row, row.originalData)
        delete row.originalData
        row.editing = false
        row.errors = {}
      } else {
        // 删除新添加的行
        editableKeys.value.splice(index, 1)
      }
    }

    // 保存密钥行
    const saveKeyRow = async (row) => {
      // 验证数据
      const errors = validateKeyRow(row)
      if (Object.keys(errors).length > 0) {
        row.errors = errors
        ElMessage.error(Object.values(errors)[0])
        return
      }

      savingKey.value = true
      const deviceId = editing.value.id
      try {
        const keyData = keyRowCommand(row)
        if (row.id) {
          await api.devices.updateKey(deviceId, row.id, keyData)
          ElMessage.success(t('devices.messages.keySaved'))
        } else {
          await api.devices.createKey(deviceId, keyData)
          ElMessage.success(t('devices.messages.keyAdded'))
        }
        row.key_value = ''
        if (showEdit.value && editing.value?.id === deviceId) await loadDeviceKeys(deviceId)
      } catch (error) {
        const { code, conflictScope } = error.response?.data || {}
        if (code === 'DEVICE_KEY_INTERVAL_OVERLAP') {
          row.errors = { valid_from_date: t(conflictScope === 'otherDevice' ? 'devices.rules.keyAssignedElsewhere' : 'devices.rules.validRangeOverlap') }
        } else if (code === 'DEVICE_KEY_INVALID') {
          row.errors = { key_value: t('devices.rules.deviceKeyMac') }
        } else {
          notifyApiError(error, t('devices.messages.keySaveFailed'))
          return
        }
        ElMessage.error(Object.values(row.errors)[0])
      } finally {
        savingKey.value = false
      }
    }

    // 删除密钥
    const deleteKey = async (key) => {
      if (key.editing) {
        ElMessage.warning(t('devices.messages.addKeyFirst'))
        return
      }
      try {
        await ElMessageBox.confirm(t('devices.messages.keyDeleteConfirm'), t('shared.messages.deleteConfirmTitle'), { type: 'warning' })
        await api.devices.deleteKey(editing.value.id, key.id)
        ElMessage.success(t('devices.messages.keyDeleted'))
        if (editableKeys.value.length === 1 && keyPage.value > 1) keyPage.value--
        await loadDeviceKeys(editing.value.id)
      } catch (error) {
        if (error !== 'cancel') {
          notifyApiError(error, t('devices.messages.keyDeleteFailed'))
        }
      }
    }

    const save = async () => {
      if (saving.value) return
      saving.value = true
      try {
        const row = editing.value
        if (!row && !(await formRef.value?.validate().catch(() => false))) return
        const hospitalId = form.hospitalId || null
        if (row) {
          if (hospitalId !== row.hospitalId) {
            await api.devices.updateHospital(row.id, hospitalId)
            ElMessage.success(t('devices.messages.updateSuccess'))
          }
        } else {
          await api.devices.create({
            seriesId: form.seriesId,
            deviceModelId: form.deviceModelId,
            number: form.number.trim(),
            suffixCode: form.suffixCode,
            hospitalId
          })
          ElMessage.success(t('devices.messages.createSuccess'))
        }
        showEdit.value = false
        await loadDevices()
      } catch (e) {
        notifyApiError(e, t('devices.messages.saveFailed'))
      } finally {
        saving.value = false
      }
    }

    const onDeviceSeriesChange = (value) => {
      const selected = selectedFormDeviceModel.value
      if (!selected || Number(selected.seriesId) !== Number(value)) {
        form.deviceModelId = null
      }
      loadDeviceModelOptions()
    }

    const onDeviceModelChange = (value) => {
      const selected = deviceModelOptions.value.find(item => Number(item.id) === Number(value)) || null
      if (selected && Number(selected.seriesId) !== form.seriesId) {
        form.seriesId = Number(selected.seriesId)
        loadDeviceModelOptions()
      }
    }

    // 使用删除确认 composable pattern
    const { confirmDelete } = useDeleteConfirm()

    const onDelete = async (row) => {
      try {
        const confirmed = await confirmDelete(row, {
          message: t('devices.messages.deleteDeviceConfirm'),
          title: t('shared.messages.deleteConfirmTitle')
        })

        if (!confirmed) return

        await api.devices.delete(row.id)
        ElMessage.success(t('shared.messages.deleteSuccess'))
        loadDevices()
      } catch (e) {
        notifyApiError(e, t('shared.messages.deleteFailed'))
      }
    }

    // 设备型号相关函数
    const formatDate = (d) => {
      if (!d) return '-'
      try {
        return new Date(d).toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      } catch {
        return String(d)
      }
    }

    const loadDeviceModelOptions = async (keyword = '') => {
      if (keyword.trim().length === 1) return
      const sequence = ++deviceModelOptionsSequence
      deviceModelOptionsLoading.value = true
      try {
        const res = await api.deviceModels.getList({
          page: 1,
          limit: 100,
          search: keyword.trim(),
          seriesId: form.seriesId || undefined,
          includeInactive: false
        })
        if (sequence !== deviceModelOptionsSequence) return
        const models = res.data.items
        const selected = selectedFormDeviceModel.value
        deviceModelOptions.value = selected && !models.some(item => item.id === selected.id) ? [selected, ...models] : models
      } catch (e) {
        if (sequence === deviceModelOptionsSequence) notifyApiError(e, t('devices.messages.loadModelsFailed'))
      } finally {
        if (sequence === deviceModelOptionsSequence) deviceModelOptionsLoading.value = false
      }
    }

    const loadDeviceModels = async () => {
      if (modelSearch.value.trim().length === 1) return
      modelsLoading.value = true
      try {
        const res = await api.deviceModels.getList({ 
          page: modelPage.value, 
          limit: modelLimit.value, 
          search: modelSearch.value,
          seriesId: modelSeriesFilterId.value || undefined,
          includeInactive: true
        })
        deviceModels.value = res.data.items
        modelTotal.value = res.data.total || 0
      } catch (e) {
        console.error('加载设备型号失败:', e)
        notifyApiError(e, t('devices.messages.loadModelsFailed'))
      } finally {
        modelsLoading.value = false
      }
    }

    const loadDeviceSeriesOptions = async () => {
      try {
        const res = await api.deviceSeries.getList()
        deviceSeriesOptions.value = res.data.items
      } catch (e) {
        console.error('加载设备系列失败:', e)
        notifyApiError(e, t('devices.messages.loadSeriesFailed'))
      }
    }

    const handleModelSearch = () => {
      if (modelSearchTimer) {
        clearTimeout(modelSearchTimer)
      }
      modelSearchTimer = setTimeout(() => {
        modelPage.value = 1
        loadDeviceModels()
      }, 300)
    }

    const handleModelSeriesFilterChange = () => {
      modelPage.value = 1
      loadDeviceModels()
    }

    const handleModelSizeChange = (newSize) => {
      modelLimit.value = newSize
      modelPage.value = 1
      loadDeviceModels()
    }

    const handleModelCurrentChange = (newPage) => {
      modelPage.value = newPage
      loadDeviceModels()
    }

    const openModelCreate = () => {
      Object.assign(modelForm, { name: '', seriesId: null })
      showModelEdit.value = true
    }

    const saveModel = async () => {
      if (savingModel.value || !(await modelFormRef.value?.validate().catch(() => false))) return
      savingModel.value = true
      try {
        await api.deviceModels.create(modelForm)
        ElMessage.success(t('devices.messages.modelAddSuccess'))
        showModelEdit.value = false
        await loadDeviceModels()
      } catch (error) {
        notifyApiError(error, t('shared.messages.operationFailed'))
      } finally {
        savingModel.value = false
      }
    }

    const onDeleteModel = async (row) => {
      try {
        await ElMessageBox.confirm(
          t('devices.messages.deleteModelConfirm'),
          t('shared.messages.deleteConfirmTitle'),
          {
            confirmButtonText: t('shared.confirm'),
            cancelButtonText: t('shared.cancel'),
            type: 'warning',
            confirmButtonClass: 'btn-primary-danger',
            cancelButtonClass: 'btn-secondary'
          }
        )
        await api.deviceModels.delete(row.id)
        ElMessage.success(t('shared.messages.deleteSuccess'))
        loadDeviceModels()
        loadDeviceModelOptions()
      } catch (e) {
        if (e !== 'cancel') {
          notifyApiError(
            e,
            e.response?.status === 409 ? t('devices.messages.modelInUseCannotDelete') : t('shared.messages.deleteFailed')
          )
        }
      }
    }

    const onToggleModelStatus = async (row) => {
      try {
        await api.deviceModels.setActive(row.id, !row.active)
        ElMessage.success(t('devices.messages.modelUpdateSuccess'))
        loadDeviceModels()
        loadDeviceModelOptions()
      } catch (e) {
        notifyApiError(e, t('shared.messages.operationFailed'))
      }
    }

    const loadHospitals = async () => {
      if (hospitalSearch.value.trim().length === 1) return
      hospitalsLoading.value = true
      try {
        const res = await api.hospitals.getList({
          page: hospitalPage.value,
          limit: hospitalLimit.value,
          search: hospitalSearch.value,
          countryCode: hospitalCountryCode.value || undefined,
          regionCode: hospitalRegionCode.value || undefined
        })
        hospitals.value = res.data.items
        hospitalTotal.value = res.data.total || 0
      } catch (e) {
        notifyApiError(e, t('devices.messages.loadHospitalsFailed'))
      } finally {
        hospitalsLoading.value = false
      }
    }

    const handleHospitalSearch = () => {
      if (hospitalSearchTimer) clearTimeout(hospitalSearchTimer)
      hospitalSearchTimer = setTimeout(() => {
        hospitalPage.value = 1
        loadHospitals()
      }, 300)
    }

    const handleHospitalSizeChange = (newSize) => {
      hospitalLimit.value = newSize
      hospitalPage.value = 1
      loadHospitals()
    }

    const handleHospitalCurrentChange = (newPage) => {
      hospitalPage.value = newPage
      loadHospitals()
    }

    const loadHospitalRegionOptions = async (country) => {
      if (!country) {
        hospitalRegionOptions.value = []
        return
      }
      try {
        const res = await api.geo.getRegions({ countryCode: country })
        hospitalRegionOptions.value = res.data.items
      } catch (e) {
        console.warn('加载医院筛选区域失败:', e?.message || e)
      }
    }

    const openHospitalEdit = (row) => {
      editingHospital.value = row || null
      Object.assign(hospitalForm, {
        name: row?.name || '',
        countryCode: row?.countryCode || '',
        regionId: row?.regionId ?? null
      })
      hospitalFormRegionSequence++
      hospitalFormRegionOptions.value = []
      hospitalFormRegionsLoading.value = false
      showHospitalEdit.value = true
    }

    const onHospitalFormCountryChange = async (countryCode) => {
      const sequence = ++hospitalFormRegionSequence
      hospitalForm.regionId = null
      hospitalFormRegionOptions.value = []
      if (!countryCode) return
      hospitalFormRegionsLoading.value = true
      try {
        const { data } = await api.geo.getRegions({ countryCode })
        if (sequence !== hospitalFormRegionSequence) return
        hospitalFormRegionOptions.value = data.items
        const undividedRegion = data.usesUndividedRegion ? data.items[0] : null
        hospitalForm.regionId = undividedRegion?.id ?? null
      } catch (error) {
        if (sequence === hospitalFormRegionSequence) notifyApiError(error, t('shared.messages.loadFailed'))
      } finally {
        if (sequence === hospitalFormRegionSequence) hospitalFormRegionsLoading.value = false
      }
    }

    const saveHospital = async () => {
      if (savingHospital.value || !(await hospitalFormRef.value?.validate().catch(() => false))) return
      savingHospital.value = true
      try {
        const current = editingHospital.value
        if (current) {
          if (hospitalForm.name !== current.name) {
            await api.hospitals.rename(current.id, hospitalForm.name)
            ElMessage.success(t('devices.messages.hospitalUpdateSuccess'))
          }
        } else {
          const { data } = await api.hospitals.resolveOrCreate(hospitalForm)
          ElMessage.success(t(data.created ? 'devices.messages.hospitalCreateSuccess' : 'devices.hospitalAlreadyExists'))
        }
        showHospitalEdit.value = false
        await loadHospitals()
      } catch (error) {
        notifyApiError(error, t('shared.messages.operationFailed'))
      } finally {
        savingHospital.value = false
      }
    }

    const onToggleHospitalStatus = async (row) => {
      if (savingHospitalStatus.value) return
      savingHospitalStatus.value = true
      try {
        await api.hospitals.setActive(row.id, !row.active)
        ElMessage.success(t('devices.messages.hospitalUpdateSuccess'))
        await loadHospitals()
      } catch (error) {
        notifyApiError(error, t('shared.messages.operationFailed'))
      } finally {
        savingHospitalStatus.value = false
      }
    }

    const onDeleteHospital = async (row) => {
      try {
        await ElMessageBox.confirm(t('devices.messages.deleteHospitalConfirm'), t('shared.messages.deleteConfirmTitle'), {
          confirmButtonText: t('shared.confirm'),
          cancelButtonText: t('shared.cancel'),
          type: 'warning'
        })
        await api.hospitals.delete(row.id)
        ElMessage.success(t('shared.messages.deleteSuccess'))
        await loadHospitals()
      } catch (e) {
        if (e !== 'cancel') {
          notifyApiError(e, t('shared.messages.deleteFailed'))
        }
      }
    }

    // 监听Tab切换，自动加载对应数据
    watch(mainTab, (newTab) => {
      if (newTab === 'models') {
        loadDeviceModels()
      } else if (newTab === 'hospitals') {
        loadHospitals()
      }
    })

    watch(hospitalCountryCode, async (newVal) => {
      hospitalRegionCode.value = ''
      await loadHospitalRegionOptions(newVal)
      if (mainTab.value === 'hospitals') {
        hospitalPage.value = 1
        loadHospitals()
      }
    })

    onMounted(() => {
      loadDevices()
      loadDeviceSeriesOptions()
      loadCountryOptions()
      // 如果默认Tab是设备型号，加载设备型号列表
      if (mainTab.value === 'models') {
        loadDeviceModels()
      } else if (mainTab.value === 'hospitals') {
        loadHospitals()
      }
    })

    return {
      t,
      mainTab,
      devices,
      total,
      page,
      limit,
      search,
      deviceSeriesFilterId,
      countryCode,
      regionCode,
      hospitalId,
      countryOptions,
      regionOptions,
      getCountryOptionLabel,
      hospitalFilterOptions,
      hospitalFilterLoading,
      hospitalFilterPlaceholder,
      hospitalFilterNoDataText,
      hospitalOptions,
      hospitalOptionsLoading,
      deviceHospitalOptions,
      selectedHospitalCountryLabel,
      selectedHospitalRegionLabel,
      filteredDeviceModelOptions,
      formatDeviceModelOption,
      deviceNumberPrefix,
      deviceNumberPreview,
      deviceNumberSuffixCodes,
      deviceNumberSuffixesLoading,
      loadDeviceNumberSuffixes,
      loading,
      saving,
      showEdit,
      activeTab,
      editing,
      form,
      rules,
      hospitalRegionRules,
      formatHospitalDisplayName,
      formRef,
      canEdit,
      // 设备型号
      deviceModels,
      deviceModelOptionsLoading,
      loadDeviceModelOptions,
      modelsLoading,
      modelPage,
      modelLimit,
      modelTotal,
      modelSearch,
      modelSeriesFilterId,
      showModelEdit,
      savingModel,
      modelFormRef,
      deviceSeriesOptions,
      getSeriesDisplayName,
      getSeriesLabel,
      modelForm,
      formatDate,
      formatKeyDateTime,
      loadDeviceModels,
      loadDeviceSeriesOptions,
      handleModelSearch,
      handleModelSeriesFilterChange,
      handleModelSizeChange,
      handleModelCurrentChange,
      openModelCreate,
      saveModel,
      onDeleteModel,
      onToggleModelStatus,
      hospitals,
      hospitalsLoading,
      hospitalPage,
      hospitalLimit,
      hospitalTotal,
      hospitalSearch,
      hospitalCountryCode,
      hospitalRegionCode,
      hospitalRegionOptions,
      showHospitalEdit,
      savingHospital,
      editingHospital,
      hospitalFormRef,
      hospitalForm,
      hospitalFormRegionOptions,
      hospitalFormRegionsLoading,
      savingHospitalStatus,
      hasDeviceReadPermission,
      maskHospitalName,
      keyPage, keyTotal,
      editableKeys,
      keysLoading,
      savingKey,
      hasNewKeyRow,
      loadDevices,
      openEdit,
      save,
      onDelete,
      handleSearch,
      handleDeviceSeriesFilterChange,
      handleDeviceSizeChange,
      handleDeviceCurrentChange,
      loadDeviceKeys,
      loadHospitals,
      loadCountryOptions,
      loadRegionOptions,
      remoteSearchHospitalsForFilter,
      remoteSearchHospitals,
      onDeviceSeriesChange,
      onDeviceModelChange,
      onCountryChange,
      onRegionChange,
      handleHospitalSearch,
      handleHospitalSizeChange,
      handleHospitalCurrentChange,
      openHospitalEdit,
      onHospitalFormCountryChange,
      suggestHospitalName,
      saveHospital,
      onDeleteHospital,
      onToggleHospitalStatus,
      addNewKeyRow,
      editKeyRow,
      cancelEditKey,
      saveKeyRow,
      deleteKey,
      tableHeight
    }
  }
}
</script>

<style scoped>
.devices-container {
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

.main-tabs {
  padding: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.main-tabs :deep(.el-tabs__content) {
  flex: 1;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.main-tabs :deep(.el-tab-pane) {
  height: 100%;
  overflow: hidden;
  display: flex;
  flex-direction: column;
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
  width: 100%;
}

.table-container :deep(.el-table__body-wrapper) {
  overflow: auto !important; /* 纵向与横向均可滚动，避免列被裁剪 */
}

.pagination-wrapper {
  display: flex;
  justify-content: center;
  flex-shrink: 0;
  padding: 8px 0 12px 0; /* 上8px， 下12px */
  margin-top: auto;
  border-top: 1px solid rgb(var(--border));
  background: rgb(var(--background));
}

.keys-management {
  padding: 10px 0;
}

.keys-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}

.keys-title {
  font-size: 14px;
  font-weight: 500;
  color: rgb(var(--text-primary));
}

.empty-keys {
  padding: 40px 0;
  text-align: center;
}

.add-key-row {
  margin-top: 16px;
  text-align: center;
}

code {
  background-color: rgb(var(--bg-secondary));
  padding: 2px 6px;
  border-radius: var(--radius-xs);
  font-family: var(--font-mono);
  font-size: 12px;
  color: rgb(var(--text-primary));
}

.error-input {
  border-color: rgb(var(--text-error-primary));
}

.error-message {
  color: rgb(var(--text-error-primary));
  font-size: 12px;
  margin-top: 4px;
}

/* Dialog 视口布局由 design-tokens 全局 --dialog-* 提供 */
</style>
