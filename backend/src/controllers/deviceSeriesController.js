const { listSeries } = require('../services/deviceDictionaryService');
const { getCapabilities } = require('../seriesStrategies/registry');

async function listDeviceSeries(req, res) {
  try {
    const rows = await listSeries();
    const items = rows.map(row => {
      const capabilities = getCapabilities(row.series_code);
      return {
        id: row.id,
        code: row.series_code,
        nameZh: row.series_name_zh,
        nameEn: row.series_name_en,
        capabilities: {
          motionParse: capabilities.motion_parse,
          surgeryAnalyze: capabilities.surgery_analyze
        }
      };
    });
    res.json({ items });
  } catch (error) {
    res.status(500).json({ code: 'INTERNAL_ERROR', message: req.t('shared.operationFailed') });
  }
}

module.exports = { listDeviceSeries };
