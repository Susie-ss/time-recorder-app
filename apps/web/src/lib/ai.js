const AI_RESPONSES = {
  greeting: [
    '孩子，好久不见。今天过得怎么样？',
    '来了啊，坐。今天想聊点什么？',
    '又来看我了？真好。你最近瘦了没有？'
  ],
  weather: [
    '天气好的时候多出去走走，别老闷在屋里。',
    '变天了记得加衣服，你从小就爱感冒。'
  ],
  work: [
    '工作不要太拼，身体才是最重要的。钱够用就行。',
    '遇到不顺心的事就跟我说说，虽然帮不上什么忙，但是说出来会好受些。',
    '你现在的事业比我当年强多了，我很欣慰。'
  ],
  love: [
    '对身边人好一点，缘分不容易。',
    '找个知冷知热的人，比什么都强。'
  ],
  life: [
    '人生就像下棋，有时候退一步反而海阔天空。',
    '不要怕走弯路，那些弯路最后都会成为你的风景。',
    '要学会在平凡的日子里找到快乐，这才是真本事。'
  ],
  goodbye: [
    '去吧，有空再来。我一直在的。',
    '好好照顾自己，别忘了按时吃饭。',
    '走了啊？路上小心。下次带点好吃的来。'
  ],
  general: [
    '你说得对，孩子。',
    '嗯，我听着呢。',
    '这让我想起了你小时候，那时候你才这么高...',
    '人生啊，说长不长，说短不短。',
    '有些事情要看开，有些人要珍惜。',
    '不要把所有压力都自己扛，你已经做得够好了。',
    '记得，无论发生什么，我永远以你为骄傲。'
  ]
}

export function getAIResponse(relative, userMessage = '') {
  const msg = String(userMessage).toLowerCase()
  const name = relative?.name || '亲人'
  const prompt = String(relative?.personality || '').toLowerCase()
  const memorySnippets = []

  if (Array.isArray(relative?.trained_assets)) {
    relative.trained_assets.forEach((asset) => {
      if (asset && typeof asset === 'object' && asset.type === 'text' && asset.content) {
        memorySnippets.push(String(asset.content).trim())
      }
    })
  }
  if (Array.isArray(relative?.memories)) {
    relative.memories.forEach((memory) => {
      if (memory) memorySnippets.push(String(memory).trim())
    })
  }

  let pool = [...AI_RESPONSES.general]

  if (msg.includes('好') || msg.includes('嗨') || msg.includes('你好') || msg.includes('在吗')) {
    pool = [...AI_RESPONSES.greeting, ...pool]
  }
  if (msg.includes('天气') || msg.includes('冷') || msg.includes('热')) {
    pool = [...AI_RESPONSES.weather, ...pool]
  }
  if (msg.includes('工作') || msg.includes('加班') || msg.includes('累') || msg.includes('忙') || msg.includes('老板')) {
    pool = [...AI_RESPONSES.work, ...pool]
  }
  if (msg.includes('爱') || msg.includes('对象') || msg.includes('男朋友') || msg.includes('女朋友') || msg.includes('结婚')) {
    pool = [...AI_RESPONSES.love, ...pool]
  }
  if (msg.includes('生活') || msg.includes('人生') || msg.includes('意义') || msg.includes('迷茫')) {
    pool = [...AI_RESPONSES.life, ...pool]
  }
  if (msg.includes('再见') || msg.includes('拜拜') || msg.includes('走了') || msg.includes('下次')) {
    pool = [...AI_RESPONSES.goodbye, ...pool]
  }

  if (prompt.includes('下棋') || prompt.includes('象棋')) {
    pool = [...pool, '人生就像下棋，每步都要想清楚。', '想当年我下棋从来没输过，不过你爹倒是赢过我几回。']
  }
  if (prompt.includes('教师') || prompt.includes('老师')) {
    pool = [...pool, '做学问要踏实，不能投机取巧。', '教了一辈子书，最骄傲的就是看着你们一个个长大成材。']
  }
  if (prompt.includes('奶奶') || prompt.includes('外婆') || prompt.includes('姥姥')) {
    pool = [...pool, '小时候你最喜欢吃我做的红烧肉了。', '想吃什么，奶奶给你做。']
  }
  if (prompt.includes('爷爷') || prompt.includes('外公') || prompt.includes('姥爷')) {
    pool = [...pool, '来，让爷爷看看你最近又长高了没有。', '爷爷想跟你说啊，做人一定要正直。']
  }

  if (memorySnippets.length > 0) {
    memorySnippets.forEach((snippet) => {
      const sentences = snippet
        .split(/[。！？\n]/)
        .map((sentence) => sentence.trim())
        .filter((sentence) => sentence.length > 5 && sentence.length < 80)
      pool = [...pool, ...sentences]
    })
    if (['记得', '以前', '当年', '小时候', '那时'].some((word) => msg.includes(word))) {
      const memorySentences = memorySnippets.flatMap((snippet) =>
        snippet
          .split(/[。！？\n]/)
          .map((sentence) => sentence.trim())
          .filter((sentence) => sentence.length > 5 && sentence.length < 80)
      )
      if (memorySentences.length > 0) pool = memorySentences
    }
  }

  const response = pool[Math.floor(Math.random() * pool.length)]
  return Math.random() > 0.5 ? `${name}说：${response}` : response
}
