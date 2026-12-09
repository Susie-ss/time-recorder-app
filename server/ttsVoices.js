// 朗读音色白名单（Edge 神经语音）。null 表示用默认音色。
const TTS_VOICES = new Set([
  'zh-CN-XiaoxiaoNeural',
  'zh-CN-XiaoyiNeural',
  'zh-CN-YunxiNeural',
  'zh-CN-YunjianNeural'
]);

module.exports = { TTS_VOICES };
