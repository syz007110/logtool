const Queue = require('bull');
const { maskDeviceKeys } = require('../utils/deviceKeyFormat');

// Redis连接配置
const redisConfig = {
  host: process.env.REDIS_HOST || 'localhost',
  port: process.env.REDIS_PORT || 6379,
  password: process.env.REDIS_PASSWORD || null,
  db: process.env.REDIS_DB || 0
};

// 队列配置
const queueOptions = {
  redis: redisConfig,
  defaultJobOptions: {
    attempts: parseInt(process.env.QUEUE_MAX_ATTEMPTS) || 3, // 重试次数
    backoff: {
      type: 'exponential',
      delay: parseInt(process.env.QUEUE_BACKOFF_DELAY) || 2000 // 初始延迟
    },
    removeOnComplete: 100, // 保留最近100个完成的任务
    removeOnFail: 50, // 保留最近50个失败的任务
    timeout: parseInt(process.env.QUEUE_TIMEOUT_MS) || 300000 // 任务超时时间：5分钟
  }
};

// 创建队列实例
const logProcessingQueue = new Queue('log-processing', queueOptions);
// CSV 导出队列（与常规日志任务分离，避免相互阻塞）
const csvExportQueue = new Queue('csv-export', {
  ...queueOptions,
  defaultJobOptions: {
    ...queueOptions.defaultJobOptions,
    priority: 10,
    timeout: parseInt(process.env.CSV_EXPORT_QUEUE_TIMEOUT_MS) || 600000, // 10分钟
    removeOnComplete: 200,
    removeOnFail: 100
  }
});

// 实时处理队列（用户请求）- 高优先级
const realtimeProcessingQueue = new Queue('realtime-processing', {
  ...queueOptions,
  defaultJobOptions: {
    ...queueOptions.defaultJobOptions,
    priority: 10, // 高优先级
    timeout: parseInt(process.env.REALTIME_QUEUE_TIMEOUT_MS) || 300000, // 5分钟
    removeOnComplete: 50,
    removeOnFail: 25
  }
});

// 历史处理队列（自动上传）- 低优先级
const historicalProcessingQueue = new Queue('historical-processing', {
  ...queueOptions,
  defaultJobOptions: {
    ...queueOptions.defaultJobOptions,
    priority: 1, // 低优先级
    timeout: parseInt(process.env.HISTORICAL_QUEUE_TIMEOUT_MS) || 600000, // 10分钟
    removeOnComplete: 200,
    removeOnFail: 100
  }
});

// 手术分析队列（与日志处理分离，避免相互影响）
const surgeryQueueLockDuration = parseInt(process.env.SURGERY_QUEUE_LOCK_DURATION_MS, 10) || 30 * 60 * 1000;
const surgeryQueueStalledInterval = parseInt(process.env.SURGERY_QUEUE_STALLED_INTERVAL_MS, 10) || 60 * 1000;
const surgeryQueueMaxStalledCount = parseInt(process.env.SURGERY_QUEUE_MAX_STALLED_COUNT, 10) || 2;
const surgeryAnalysisQueue = new Queue('surgery-analysis', {
  ...queueOptions,
  settings: {
    lockDuration: surgeryQueueLockDuration,
    stalledInterval: surgeryQueueStalledInterval,
    maxStalledCount: surgeryQueueMaxStalledCount
  },
  defaultJobOptions: {
    ...queueOptions.defaultJobOptions,
    // 手术统计分析可能更耗时，适当放宽超时时间
    timeout: parseInt(process.env.SURGERY_QUEUE_TIMEOUT_MS) || 1800000,
    removeOnComplete: 200,
    removeOnFail: 100
  }
});

// MotionData 处理队列（数据回放上传和打包下载）
const motionDataQueue = new Queue('motion-data', {
  ...queueOptions,
  defaultJobOptions: {
    ...queueOptions.defaultJobOptions,
    priority: 10, // 高优先级（用户主动操作）
    timeout: parseInt(process.env.MOTION_DATA_QUEUE_TIMEOUT_MS) || 900000, // 15分钟（打包可能较慢）
    removeOnComplete: 50,
    removeOnFail: 25
  }
});

// KnowledgeBase ingest queue（docx/md/txt → chunks → PG → ES）
const kbIngestQueue = new Queue('kb-ingest', {
  ...queueOptions,
  defaultJobOptions: {
    ...queueOptions.defaultJobOptions,
    priority: 5,
    timeout: parseInt(process.env.KB_QUEUE_TIMEOUT_MS) || 600000, // 10分钟
    removeOnComplete: 200,
    removeOnFail: 100
  }
});

// Conversation message queue（会话消息异步处理）
const conversationMessageQueue = new Queue('conversation-message', {
  ...queueOptions,
  defaultJobOptions: {
    ...queueOptions.defaultJobOptions,
    priority: 8,
    attempts: parseInt(process.env.SESSION_QUEUE_MAX_RETRIES, 10) || 3,
    backoff: {
      type: 'exponential',
      delay: parseInt(process.env.SESSION_QUEUE_BACKOFF_MS, 10) || 500
    },
    timeout: parseInt(process.env.SESSION_QUEUE_TIMEOUT_MS, 10) || 30000, // 30秒
    // 遵循现有策略：保留最近N条
    removeOnComplete: parseInt(process.env.SESSION_QUEUE_REMOVE_ON_COMPLETE, 10) || 100,
    removeOnFail: parseInt(process.env.SESSION_QUEUE_REMOVE_ON_FAIL, 10) || 50
  }
});

// Attachment scan queue（附件识别预处理）
const attachmentScanQueue = new Queue('attachment-scan', {
  ...queueOptions,
  defaultJobOptions: {
    ...queueOptions.defaultJobOptions,
    priority: 9,
    attempts: parseInt(process.env.ATTACHMENT_SCAN_MAX_RETRIES, 10) || 2,
    backoff: {
      type: 'exponential',
      delay: parseInt(process.env.ATTACHMENT_SCAN_BACKOFF_MS, 10) || 500
    },
    timeout: parseInt(process.env.ATTACHMENT_SCAN_TIMEOUT_MS, 10) || 30000,
    removeOnComplete: parseInt(process.env.ATTACHMENT_SCAN_REMOVE_ON_COMPLETE, 10) || 100,
    removeOnFail: parseInt(process.env.ATTACHMENT_SCAN_REMOVE_ON_FAIL, 10) || 50
  }
});

// Async tool governance queue（异步工具超时治理）
const asyncToolGovernanceQueue = new Queue('async-tool-governance', {
  ...queueOptions,
  defaultJobOptions: {
    ...queueOptions.defaultJobOptions,
    priority: 6,
    attempts: parseInt(process.env.AGENT_ASYNC_TOOL_GOVERNANCE_MAX_RETRIES, 10) || 2,
    backoff: {
      type: 'exponential',
      delay: parseInt(process.env.AGENT_ASYNC_TOOL_GOVERNANCE_BACKOFF_MS, 10) || 1000
    },
    timeout: parseInt(process.env.AGENT_ASYNC_TOOL_GOVERNANCE_TIMEOUT_MS, 10) || 30000,
    removeOnComplete: parseInt(process.env.AGENT_ASYNC_TOOL_GOVERNANCE_REMOVE_ON_COMPLETE, 10) || 100,
    removeOnFail: parseInt(process.env.AGENT_ASYNC_TOOL_GOVERNANCE_REMOVE_ON_FAIL, 10) || 50
  }
});

// Exceptions can include untrusted filenames, message text and Redis command arguments.
for (const queue of [logProcessingQueue, csvExportQueue, realtimeProcessingQueue, historicalProcessingQueue,
  surgeryAnalysisQueue, motionDataQueue, kbIngestQueue, conversationMessageQueue, attachmentScanQueue, asyncToolGovernanceQueue]) {
  queue.on('error', error => {
    const message = maskDeviceKeys(error.message);
    if (queue === surgeryAnalysisQueue && message.includes('Lock mismatch')) {
      console.warn('[手术分析队列] 任务锁冲突（建议检查多进程并发与任务耗时）:', message);
      return;
    }
    console.error(`[${queue.name}] 队列错误:`, message);
  });
  queue.on('failed', (job, error) => {
    console.error(`[${queue.name}] 任务 ${maskDeviceKeys(job?.id)} 失败:`, maskDeviceKeys(error?.message));
  });
  queue.on('completed', job => {
    console.log(`[${queue.name}] 任务 ${maskDeviceKeys(job.id)} 完成`);
  });
}

for (const queue of [logProcessingQueue, csvExportQueue, motionDataQueue]) {
  queue.on('stalled', job => {
    console.warn(`[${queue.name}] 任务 ${maskDeviceKeys(job.id)} 停滞`);
  });
}

module.exports = {
  logProcessingQueue,
  csvExportQueue,
  realtimeProcessingQueue,
  historicalProcessingQueue,
  surgeryAnalysisQueue,
  motionDataQueue,
  kbIngestQueue,
  conversationMessageQueue,
  attachmentScanQueue,
  asyncToolGovernanceQueue,
  redisConfig,
  queueOptions
};
