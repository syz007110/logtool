require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });
const { postgresqlSequelize } = require('../config/postgresql');

(async () => {
  await postgresqlSequelize.authenticate();
  const [rows] = await postgresqlSequelize.query(`
    SELECT surgery_id,
           to_char(start_time, 'YYYY-MM-DD HH24:MI:SS') AS start_time,
           to_char(end_time, 'YYYY-MM-DD HH24:MI:SS') AS end_time,
           structured_data->'surgery_stats'->'surgical_stage' AS stage
    FROM surgeries
    WHERE surgery_id IN ('4371-17-202609091428', '4371-17-202609091014')
    ORDER BY start_time
  `);
  for (const row of rows) {
    const stage = row.stage || {};
    const pick = (key) => {
      const item = stage[key] || {};
      return `${item.start_time || '-'} .. ${item.end_time || '-'} (${item.total_duration ?? '-'} min)`;
    };
    console.log(row.surgery_id, row.start_time, row.end_time);
    console.log('  positioning', pick('positioning_stage'));
    console.log('  install', pick('instrument_installation_stage'));
    console.log('  operation', pick('surgery_operation_stage'));
  }
  await postgresqlSequelize.close();
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
