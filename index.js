const fs = require('fs');
const path = require('path');
const {
  Client,
  GatewayIntentBits,
  Partials,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  PermissionFlagsBits,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  ActivityType,
  AttachmentBuilder,
  EmbedBuilder,
} = require('discord.js');

const config = require('./config.json');
const token = process.env.DISCORD_TOKEN;
if (!token) throw new Error('Missing DISCORD_TOKEN environment variable');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildPresences,
  ],
  partials: [Partials.Channel, Partials.Message, Partials.Reaction, Partials.GuildMember, Partials.User],
});

process.on('unhandledRejection', err => console.error('Unhandled:', err));
process.on('uncaughtException', err => console.error('Uncaught:', err));

const ticketOwners = new Map();
const pendingReview = new Map();
const transcripts = new Map();
const messageCache = new Map();
const logChannelCache = new Map();

function cacheMessage(message) {
  if (!message.guild || message.author?.bot) return;
  messageCache.set(message.id, {
    id: message.id,
    authorId: message.author.id,
    authorTag: message.author.tag,
    authorAvatar: message.author.displayAvatarURL({ size: 256 }),
    content: message.content || '',
    attachments: [...message.attachments.values()].map(a => ({ url: a.url, name: a.name, contentType: a.contentType })),
    channelId: message.channelId,
    channelName: message.channel?.name || 'unknown',
    createdAt: message.createdTimestamp,
  });
  if (messageCache.size > 5000) messageCache.delete(messageCache.keys().next().value);
}
function getCachedMessage(id) { return messageCache.get(id); }

const MENTION_ROLE = '1573739587786903693';
const COUNT_EMOJI = '<a:Count:1574427839892029513>';
const EMAIL_EMOJI = '<:Email:1574427842756743319>';
const LOG_CATEGORY = '1573813121636638810';

const ALL_LOG_CHANNELS = [
  'تكتات-لوج',
  'باند-لوج',
  'فك-باند-لوج',
  'كيك-لوج',
  'تايم-اوت-لوج',
  'مسح-رسائل-لوج',
  'دخول-لوج',
  'خروج-لوج',
  'تعديل-رسائل-لوج',
];

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const TRANSCRIPTS_DIR = path.join(__dirname, 'transcripts');
if (!fs.existsSync(TRANSCRIPTS_DIR)) fs.mkdirSync(TRANSCRIPTS_DIR, { recursive: true });

function saveTranscriptToDisk(transcriptId, data) {
  try {
    const safeId = transcriptId.replace(/[^a-zA-Z0-9-_]/g, '_');
    fs.writeFileSync(path.join(TRANSCRIPTS_DIR, `${safeId}.json`), JSON.stringify(data, null, 2));
    fs.writeFileSync(path.join(TRANSCRIPTS_DIR, `${safeId}.txt`), data.text || '');
  } catch {}
}

function loadTranscriptsFromDisk() {
  try {
    const files = fs.readdirSync(TRANSCRIPTS_DIR).filter(f => f.endsWith('.json'));
    for (const file of files) {
      try {
        const data = JSON.parse(fs.readFileSync(path.join(TRANSCRIPTS_DIR, file), 'utf-8'));
        const id = file.replace('.json', '');
        const originalId = data._id || id;
        transcripts.set(originalId, data);
        transcripts.set(id, data);
      } catch {}
    }
    console.log(`Loaded ${transcripts.size} transcripts from disk`);
  } catch {}
}

function getTranscript(transcriptId) {
  if (transcripts.has(transcriptId)) return transcripts.get(transcriptId);
  try {
    const safeId = transcriptId.replace(/[^a-zA-Z0-9-_]/g, '_');
    const filePath = path.join(TRANSCRIPTS_DIR, `${safeId}.json`);
    if (fs.existsSync(filePath)) {
      const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      transcripts.set(transcriptId, data);
      return data;
    }
    const files = fs.readdirSync(TRANSCRIPTS_DIR).filter(f => f.endsWith('.json'));
    for (const file of files) {
      const data = JSON.parse(fs.readFileSync(path.join(TRANSCRIPTS_DIR, file), 'utf-8'));
      if (data._id === transcriptId) {
        transcripts.set(transcriptId, data);
        return data;
      }
    }
  } catch {}
  return null;
}

function cleanChannelName(username) {
  let name = username.toLowerCase().replace(/[^a-z0-9-_]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  if (!name) name = 'user';
  return `ticket-${name}`.slice(0, 100);
}

function parseEmoji(str) {
  if (!str) return null;
  const m = String(str).match(/<?a?:?(\w+):(\d+)>?/);
  if (m) return `${m[1]}:${m[2]}`;
  return str;
}

function transparentContainer(...texts) {
  const container = new ContainerBuilder();
  texts.forEach((t, i) => {
    if (i > 0) container.addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true));
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(t));
  });
  return container;
}

// ===== اللوحة الجديدة حق فتح التكت - Components V2 باللون الأخضر =====
function buildTicketOpenContainer(user, q1, q2, q3) {
  const container = new ContainerBuilder().setAccentColor(0x00FF66);
  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(`<@&${MENTION_ROLE}> ${user}`)
  );
  container.addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true));
  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      `# طلب جديد <a:shop:1575421510582272080>\n` +
      `العميل <:g_Heart_Cartoon_Green:1573813755236589578> ${user}`
    )
  );
  container.addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true));
  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      `__**ما هو المقابل حقك**__ <a:questions:1575421519365017623>\n` +
      `${q1} <:GreenArrow:1574427832862515210>\n\n` +
      `__**ماهو الغرض الي راح اطورها**__ <a:questions:1575421519365017623>\n` +
      `${q2} <:GreenArrow:1574427832862515210>\n\n` +
      `__**ما هو اسم حسابك**__ <a:questions:1575421519365017623>\n` +
      `${q3} <:GreenArrow:1574427832862515210>`
    )
  );
  container.addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true));
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# by Y2.`));
  return container;
}

async function getLogChannel(guild, channelName) {
  const key = `${guild.id}:${channelName}`;
  if (logChannelCache.has(key)) return logChannelCache.get(key);
  let ch = guild.channels.cache.find(c => c.name === channelName && c.type === ChannelType.GuildText);
  if (ch) { logChannelCache.set(key, ch); return ch; }
  ch = await guild.channels.create({
    name: channelName,
    type: ChannelType.GuildText,
    parent: LOG_CATEGORY,
    permissionOverwrites: [
      { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] },
      { id: MENTION_ROLE, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory] },
      { id: config.supportRole, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory] },
    ],
  }).catch(() => null);
  if (ch) logChannelCache.set(key, ch);
  return ch;
}

async function setupAllLogChannels(guild) {
  console.log('Setting up all log channels...');
  await guild.channels.fetch().catch(() => {});
  for (const name of ALL_LOG_CHANNELS) {
    const existing = guild.channels.cache.find(c => c.name === name);
    if (existing) { logChannelCache.set(`${guild.id}:${name}`, existing); console.log(`Log channel already exists: ${name}`); continue; }
    try {
      const ch = await guild.channels.create({
        name,
        type: ChannelType.GuildText,
        parent: LOG_CATEGORY,
        permissionOverwrites: [
          { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] },
          { id: MENTION_ROLE, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory] },
          { id: config.supportRole, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory] },
        ],
      });
      logChannelCache.set(`${guild.id}:${name}`, ch);
      console.log(`Created log channel: ${name}`);
    } catch (e) { console.error(`Failed ${name}:`, e.message); }
  }
  console.log('All log channels ready ✅');
}

function buildValorLog({ title, color, targetUser, executorText, reasonText, extra }) {
  const embed = new EmbedBuilder()
    .setColor(color)
    .setAuthor({ name: targetUser?.tag || targetUser?.username || 'غير معروف', iconURL: targetUser?.displayAvatarURL?.({ size: 128 }) || undefined })
    .setDescription(
      `# ${title}\n` +
      `${targetUser ? `<@${targetUser.id}>` : 'غير معروف'}\n\n` +
      `**المسؤول**\n${executorText || 'غير معروف'}\n\n` +
      `**السبب**\n\`\`\`\n${reasonText || 'بدون سبب'}\n\`\`\`` +
      (extra ? `\n\n${extra}` : '')
    )
    .setFooter({ text: `${client.user?.username || 'Y2 . Development'}` })
    .setTimestamp();
  if (targetUser?.displayAvatarURL) embed.setThumbnail(targetUser.displayAvatarURL({ size: 256 }));
  return embed;
}

function buildDeleteLog({ cached, deleter, channel }) {
  const authorTag = cached?.authorTag || 'غير معروف';
  const authorId = cached?.authorId;
  const content = (cached?.content || '').trim();
  const atts = cached?.attachments || [];
  const firstImage = atts.find(a => a.contentType?.startsWith('image/') || /\.(png|jpg|jpeg|gif|webp)$/i.test(a.name || ''));
  const embed = new EmbedBuilder()
    .setColor(0xFF0000)
    .setAuthor({ name: authorTag, iconURL: cached?.authorAvatar || undefined })
    .setDescription(
      `# تم مسح رسالة\n` +
      `${authorId ? `<@${authorId}>` : authorTag}\n\n` +
      `**الروم**\n${channel ? `<#${channel.id}>` : 'غير معروف'}\n\n` +
      `**اللي حذفها**\n${deleter ? `<@${deleter.id}> (${deleter.tag})` : 'صاحب الرسالة نفسه'}\n\n` +
      `**الرسالة**\n\`\`\`\n${content ? content.slice(0, 1000) : '(ما فيها نص - صورة / ملف فقط)'}\n\`\`\`` +
      (atts.length ? `\n**المرفقات (${atts.length})**\n${atts.map(a => `[${a.name}](${a.url})`).join('\n')}` : '')
    )
    .setFooter({ text: `${client.user?.username || 'Y2 . Development'}` })
    .setTimestamp();
  if (authorId && cached?.authorAvatar) embed.setThumbnail(cached.authorAvatar);
  if (firstImage) embed.setImage(firstImage.url);
  return embed;
}

function buildEditLog({ cached, newContent, channel, author }) {
  const authorTag = cached?.authorTag || author?.tag || 'غير معروف';
  const authorId = cached?.authorId || author?.id;
  const embed = new EmbedBuilder()
    .setColor(0xFEE75C)
    .setAuthor({ name: authorTag, iconURL: cached?.authorAvatar || author?.displayAvatarURL?.({ size: 128 }) || undefined })
    .setDescription(
      `# تم تعديل رسالة\n` +
      `${authorId ? `<@${authorId}>` : authorTag}\n\n` +
      `**الروم**\n${channel ? `<#${channel.id}>` : 'غير معروف'}\n\n` +
      `**قبل**\n\`\`\`\n${(cached?.content || '(فاضي)').slice(0, 800)}\n\`\`\`\n` +
      `**بعد**\n\`\`\`\n${(newContent || '(فاضي)').slice(0, 800)}\n\`\`\``
    )
    .setFooter({ text: `${client.user?.username || 'Y2 . Development'}` })
    .setTimestamp();
  if (cached?.authorAvatar) embed.setThumbnail(cached.authorAvatar);
  return embed;
}

// بدون ويبهوك - سريع من الكاش
async function sendWebhookLog(guild, channelName, embedOrContent, files = [], components = []) {
  try {
    const ch = await getLogChannel(guild, channelName);
    if (!ch) return null;
    const isEmbed = embedOrContent && typeof embedOrContent === 'object' && embedOrContent.data;
    const payload = isEmbed
      ? { embeds: [embedOrContent], files, components: components.length ? components : undefined }
      : { content: embedOrContent, files, components: components.length ? components : undefined };
    return await ch.send({ ...payload, allowedMentions: { parse: ['users', 'roles'] } });
  } catch (e) {
    console.error('Log error:', channelName, e.message);
    return null;
  }
}

async function getAvailableTicketCategory(guild) {
  const main = guild.channels.cache.get(config.ticketCategory);
  if (!main) return null;
  const countIn = (catId) => guild.channels.cache.filter(c => c.parentId === catId).size;
  if (countIn(main.id) < 50) return main;
  for (let i = 2; i <= 10; i++) {
    const name = `${main.name} - ${i}`;
    const existing = guild.channels.cache.find(c => c.type === ChannelType.GuildCategory && c.name === name);
    if (existing && countIn(existing.id) < 50) return existing;
  }
  for (let i = 2; i <= 10; i++) {
    const name = `${main.name} - ${i}`;
    const exists = guild.channels.cache.find(c => c.type === ChannelType.GuildCategory && c.name === name);
    if (exists) continue;
    const newCat = await guild.channels.create({
      name,
      type: ChannelType.GuildCategory,
      position: main.position + (i - 1),
      permissionOverwrites: [
        { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
        { id: MENTION_ROLE, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] },
        { id: config.supportRole, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageMessages] },
      ],
    });
    return newCat;
  }
  return main;
}

function buildPanel() {
  const container = new ContainerBuilder();
  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      `-__**طلب تطوير**__\n\n` +
      `__**عـزيـزي العضو .**__\n` +
      `-__**لطـلب تطـوير اضـغط على الزر الذي بالاسفـل**__\n` +
      `-__**يرجـى تعـبئه الاسـتبيان بشكل صحـيح**__\n` +
      `-__**نـرجـوا الألـتـزام بـالـمـلاحـظـات وعـدم مـخـالـفـتـهـا .**__\n\n` +
      `**( مـع تـمـنـيـاتـنـا لـكـم بـالـتـوفـيـق )**`
    )
  );
  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('open_ticket')
        .setLabel('افتح تذكرة')
        .setEmoji({ id: '1573813755236589578', name: 'g_Heart_Cartoon_Green' })
        .setStyle(ButtonStyle.Secondary)
    )
  );
  container.addMediaGalleryComponents(
    new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('https://imglink.cc/cdn/YNTRslEXW8.webp'))
  );
  container.addMediaGalleryComponents(
    new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('https://imglink.cc/cdn/wkPOM7AntL.png'))
  );
  return { components: [container], flags: MessageFlags.IsComponentsV2 };
}

function buildTicketModal() {
  const modal = new ModalBuilder().setCustomId('modal:ticket_open').setTitle('فتح تذكرة');
  modal.addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('q1').setLabel('ما هو المقابل حقك؟').setStyle(TextInputStyle.Paragraph).setRequired(true)),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('q2').setLabel('ماهو الغرض او الاغراض الي راح اطورها؟').setStyle(TextInputStyle.Paragraph).setRequired(true)),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('q3').setLabel('ما هو اسم حسابك').setStyle(TextInputStyle.Short).setRequired(true))
  );
  return modal;
}

async function buildTranscript(channel) {
  let all = [];
  let lastId = null;
  while (true) {
    const opts = { limit: 100 };
    if (lastId) opts.before = lastId;
    const fetched = await channel.messages.fetch(opts).catch(() => null);
    if (!fetched || fetched.size === 0) break;
    all.push(...fetched.values());
    lastId = fetched.last().id;
    if (fetched.size < 100) break;
  }
  all.reverse();
  return all.map(m => {
    const time = new Date(m.createdTimestamp).toLocaleString('ar-SA', { timeZone: 'Asia/Riyadh' });
    const author = m.author?.tag || 'Unknown';
    let content = m.content || '';
    if (m.embeds?.length) content += ` [Embed: ${m.embeds.map(e => e.title || e.description || '').join(' | ')}]`;
    if (m.attachments?.size) content += ` [Attachments: ${[...m.attachments.values()].map(a => a.url).join(', ')}]`;
    return `[${time}] ${author}: ${content}`;
  }).join('\n');
}

async function createTicket(interaction, q1, q2, q3) {
  const guild = interaction.guild;
  const user = interaction.user;
  const existing = guild.channels.cache.find(ch => ch.topic === `ticket:${user.id}`);
  if (existing) {
    if (interaction.deferred || interaction.replied) return interaction.editReply({ content: `عندك تذكرة مفتوحة بالفعل: ${existing}` });
    return interaction.reply({ content: `عندك تذكرة مفتوحة بالفعل: ${existing}`, flags: MessageFlags.Ephemeral });
  }
  if (!interaction.deferred && !interaction.replied) await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  try {
    await interaction.editReply({ content: `${COUNT_EMOJI}` }).catch(() => {});
    await sleep(2000);
    const category = await getAvailableTicketCategory(guild);
    if (!category) return interaction.editReply({ content: 'ما لقيت كاتقوري التكتات.' });
    const channel = await guild.channels.create({
      name: cleanChannelName(user.username),
      type: ChannelType.GuildText,
      parent: category.id,
      topic: `ticket:${user.id}`,
      permissionOverwrites: [
        { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
        { id: user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] },
        { id: MENTION_ROLE, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageMessages] },
        { id: config.supportRole, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageMessages] },
      ],
    });
    ticketOwners.set(channel.id, user.id);
    const container = buildTicketOpenContainer(user, q1, q2, q3);
    const closeRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('close_ticket').setLabel('إغلاق التذكرة').setStyle(ButtonStyle.Danger)
    );
    await channel.send({ components: [container, closeRow], flags: MessageFlags.IsComponentsV2 });
    await interaction.editReply({ content: `تم فتح تذكرتك: ${channel}` }).catch(() => {});
  } catch (err) {
    console.error('Create ticket error:', err);
    await interaction.editReply({ content: 'صار خطأ وانا افتح التذكرة.' }).catch(() => {});
  }
}

async function closeTicket(interaction) {
  const channel = interaction.channel;
  if (!channel.topic?.startsWith('ticket:')) return interaction.reply({ content: 'هذا مو روم تذكرة.', flags: MessageFlags.Ephemeral });
  const isStaff = interaction.member.roles.cache.has(config.supportRole) || interaction.member.roles.cache.has(MENTION_ROLE) || interaction.member.permissions.has(PermissionFlagsBits.Administrator);
  if (!isStaff) return interaction.reply({ content: 'فقط فريق الدعم يقدر يغلق التذكرة.', flags: MessageFlags.Ephemeral });
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const ownerId = ticketOwners.get(channel.id) || channel.topic?.replace('ticket:', '');
  const closedBy = interaction.user;
  const now = new Date().toLocaleString('ar-SA', { timeZone: 'Asia/Riyadh' });
  let transcriptText = 'لا يوجد رسائل';
  try { transcriptText = await buildTranscript(channel); } catch {}
  const transcriptId = `${channel.id}-${Date.now()}`;
  const transcriptData = { _id: transcriptId, text: transcriptText, ownerId, channelName: channel.name, closedBy: closedBy.tag, closedById: closedBy.id, closedAt: now };
  transcripts.set(transcriptId, transcriptData);
  saveTranscriptToDisk(transcriptId, transcriptData);
  const file = new AttachmentBuilder(Buffer.from(transcriptText, 'utf-8'), { name: `transcript-${channel.name}.txt` });
  const file2 = new AttachmentBuilder(Buffer.from(transcriptText, 'utf-8'), { name: `transcript-${channel.name}.txt` });
  if (ownerId) {
    try {
      const ownerUser = await client.users.fetch(ownerId);
      await ownerUser.send({ content: `**الوقت${COUNT_EMOJI} **: ${now}\n**الذي اغلق التذكرة**: ${closedBy}\n**صاحب التذكرة**: <@${ownerId}>\n**الترانسكريبت ${EMAIL_EMOJI} **: موجود بالملف تحت`, files: [file] }).catch(() => {});
    } catch {}
  }
  const ownerUserForLog = ownerId ? await client.users.fetch(ownerId).catch(() => null) : null;
  const ticketEmbed = new EmbedBuilder()
    .setColor(0x5865F2)
    .setAuthor({ name: ownerUserForLog?.tag || channel.name, iconURL: ownerUserForLog?.displayAvatarURL({ size: 128 }) || undefined })
    .setDescription(`# تم إغلاق التذكرة\n${ownerId ? `<@${ownerId}>` : 'غير معروف'}\n\n**اسم الروم**\n\`${channel.name}\`\n\n**صاحب التذكرة**\n${ownerId ? `<@${ownerId}>` : 'غير معروف'}\n\n**الذي أغلقها**\n${closedBy} (${closedBy.tag})\n\n**الوقت**\n${now}\n\n**الترانسكريبت**\nاضغط الزر تحت عشان يجيك الملف لك انت بس.`)
    .setFooter({ text: `${client.user?.username || 'Y2 . Development'}` })
    .setTimestamp();
  if (ownerUserForLog) ticketEmbed.setThumbnail(ownerUserForLog.displayAvatarURL({ size: 256 }));
  const transcriptRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`view_transcript:${transcriptId}`).setLabel('عرض الترانسكريبت').setStyle(ButtonStyle.Secondary)
  );
  await sendWebhookLog(interaction.guild, 'تكتات-لوج', ticketEmbed, [file2], [transcriptRow]);
  ticketOwners.delete(channel.id);
  if (ownerId) pendingReview.delete(ownerId);
  await interaction.editReply({ content: 'تم ارسال الترانسكريبت لصاحب التكت ولروم اللوق، جاري حذف التذكرة...' });
  setTimeout(() => channel.delete().catch(() => {}), 3000);
}

async function handleDone(message) {
  const channel = message.channel;
  const isStaff = message.member.roles.cache.has(config.supportRole) || message.member.roles.cache.has(MENTION_ROLE) || message.member.permissions.has(PermissionFlagsBits.Administrator);
  if (!isStaff) return;
  if (!channel.topic?.startsWith('ticket:')) return;
  const ownerId = channel.topic.replace('ticket:', '');
  await message.delete().catch(() => {});
  const container = new ContainerBuilder();
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`<@${ownerId}>\n\n## التقـيم ${config.heartEmoji}\n\n> أهلاً <@${ownerId}>!\n\n> تم الانتهاء من طلبك ${config.heartEmoji}\n> نتمنى تكون الخدمة وصلت لتوقعاتك\n\n> شاركنا رأيك في شات التقييم:\n> <#${config.reviewChannel}>\n\n-# by Y2.`));
  if (config.reviewImage) {
    container.addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true));
    container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(config.reviewImage)));
  }
  await channel.send({ components: [container], flags: MessageFlags.IsComponentsV2 }).catch(() => {});
  const reviewChannel = message.guild.channels.cache.get(config.reviewChannel);
  if (reviewChannel) await reviewChannel.permissionOverwrites.edit(ownerId, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true }).catch(() => {});
  pendingReview.set(ownerId, channel.id);
}

async function handleReview(message) {
  if (message.channel.id !== config.reviewChannel) return;
  if (message.author.bot) return;
  if (!message.content || message.content.startsWith('-')) return;
  if (!pendingReview.has(message.author.id)) return;
  const heart = parseEmoji(config.heartEmoji);
  const check = parseEmoji(config.checkEmoji);
  if (heart) await message.react(heart).catch(() => {});
  if (check) await message.react(check).catch(() => {});
  setTimeout(async () => {
    const container = new ContainerBuilder();
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`<@${message.author.id}>\n\n${config.heartEmoji} شكراً على تقييمك <@${message.author.id}>!\n-# by Y2.`));
    if (config.reviewImage) {
      container.addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true));
      container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(config.reviewImage)));
    }
    await message.channel.send({ components: [container], flags: MessageFlags.IsComponentsV2 }).catch(() => {});
  }, 800);
  setTimeout(async () => {
    await message.channel.permissionOverwrites.edit(message.author.id, { SendMessages: false }).catch(() => {});
    pendingReview.delete(message.author.id);
  }, 1500);
}

client.once('ready', async () => {
  console.log(`Logged in as ${client.user.tag}`);
  loadTranscriptsFromDisk();
  client.user.setPresence({
    activities: [{ name: 'Custom Status', type: ActivityType.Custom, state: '.Y2 Sys,' }],
    status: 'idle'
  });
  const guild = client.guilds.cache.get(config.guildId) || client.guilds.cache.first();
  if (guild) await setupAllLogChannels(guild);
  else for (const g of client.guilds.cache.values()) await setupAllLogChannels(g);
  const panelChannel = client.channels.cache.get(config.ticketPanelChannel);
  if (panelChannel) {
    const msgs = await panelChannel.messages.fetch({ limit: 10 }).catch(() => null);
    const existing = msgs?.find(m => m.author.id === client.user.id && m.components.length > 0);
    if (!existing) await panelChannel.send(buildPanel()).catch(() => {});
  }
});

client.on('guildBanAdd', async (ban) => {
  const audit = await ban.guild.fetchAuditLogs({ type: 22, limit: 1 }).catch(() => null);
  const executor = audit?.entries.first()?.executor;
  sendWebhookLog(ban.guild, 'باند-لوج', buildValorLog({ title: 'تم حظر', color: 0xFF0000, targetUser: ban.user, executorText: executor ? `${executor}` : 'غير معروف', reasonText: ban.reason || 'بدون سبب' }));
});

client.on('guildBanRemove', async (ban) => {
  const audit = await ban.guild.fetchAuditLogs({ type: 23, limit: 1 }).catch(() => null);
  const executor = audit?.entries.first()?.executor;
  sendWebhookLog(ban.guild, 'فك-باند-لوج', buildValorLog({ title: 'تم فك الحظر', color: 0x57F287, targetUser: ban.user, executorText: executor ? `${executor}` : 'غير معروف', reasonText: ban.reason || 'بدون سبب' }));
});

client.on('guildMemberRemove', async (member) => {
  const audit = await member.guild.fetchAuditLogs({ type: 20, limit: 1 }).catch(() => null);
  const entry = audit?.entries.first();
  if (!entry || Date.now() - entry.createdTimestamp > 5000) {
    sendWebhookLog(member.guild, 'خروج-لوج', buildValorLog({ title: 'تم خروج', color: 0xFEE75C, targetUser: member.user, executorText: 'غادر بنفسه', reasonText: 'خروج عادي من السيرفر' }));
    return;
  }
  sendWebhookLog(member.guild, 'كيك-لوج', buildValorLog({ title: 'تم طرد', color: 0xFF0000, targetUser: member.user, executorText: `${entry.executor}`, reasonText: entry.reason || 'بدون سبب' }));
});

client.on('guildMemberAdd', async (member) => {
  sendWebhookLog(member.guild, 'دخول-لوج', buildValorLog({ title: 'تم دخول', color: 0x57F287, targetUser: member.user, executorText: 'دخل بنفسه', reasonText: `حسابه انصنع: <t:${Math.floor(member.user.createdTimestamp / 1000)}:R>` }));
});

client.on('guildMemberUpdate', async (oldMember, newMember) => {
  const oldTimeout = oldMember.communicationDisabledUntilTimestamp;
  const newTimeout = newMember.communicationDisabledUntilTimestamp;
  if (oldTimeout === newTimeout) return;
  if (newTimeout && newTimeout > Date.now()) {
    const audit = await newMember.guild.fetchAuditLogs({ type: 24, limit: 1 }).catch(() => null);
    const executor = audit?.entries.first()?.executor;
    sendWebhookLog(newMember.guild, 'تايم-اوت-لوج', buildValorLog({ title: 'تم إعطاء تايم اوت', color: 0xE67E22, targetUser: newMember.user, executorText: executor ? `${executor}` : 'غير معروف', reasonText: `الى: <t:${Math.floor(newTimeout / 1000)}:R>` }));
  }
});

client.on('messageDelete', async (message) => {
  try {
    const guild = message.guild || client.guilds.cache.get(config.guildId);
    if (!guild) return;
    if (message.channel?.topic?.startsWith('ticket:')) return;
    const cached = getCachedMessage(message.id) || {
      authorTag: message.author?.tag || 'غير معروف',
      authorId: message.author?.id,
      authorAvatar: message.author?.displayAvatarURL?.({ size: 256 }),
      content: message.content || '',
      attachments: [...(message.attachments?.values() || [])].map(a => ({ url: a.url, name: a.name, contentType: a.contentType })),
    };
    if (!cached.authorId) return;
    let deleter = null;
    try {
      const audit = await guild.fetchAuditLogs({ type: 72, limit: 5 }).catch(() => null);
      const entry = audit?.entries.find(e => e.target?.id === cached.authorId && Date.now() - e.createdTimestamp < 5000);
      if (entry) deleter = entry.executor;
    } catch {}
    sendWebhookLog(guild, 'مسح-رسائل-لوج', buildDeleteLog({ cached, deleter, channel: message.channel }));
    messageCache.delete(message.id);
  } catch (e) { console.error('messageDelete error:', e); }
});

client.on('messageUpdate', async (oldMessage, newMessage) => {
  try {
    if (!newMessage.guild || newMessage.author?.bot) return;
    if (oldMessage.content === newMessage.content) return;
    if (newMessage.channel.topic?.startsWith('ticket:')) return;
    const cached = getCachedMessage(newMessage.id) || { authorTag: newMessage.author?.tag, authorId: newMessage.author?.id, authorAvatar: newMessage.author?.displayAvatarURL?.({ size: 256 }), content: oldMessage.content || '' };
    sendWebhookLog(newMessage.guild, 'تعديل-رسائل-لوج', buildEditLog({ cached, newContent: newMessage.content, channel: newMessage.channel, author: newMessage.author }));
    cacheMessage(newMessage);
  } catch {}
});

client.on('interactionCreate', async interaction => {
  try {
    if (interaction.isButton()) {
      if (interaction.customId === 'open_ticket') {
        const existing = interaction.guild.channels.cache.find(ch => ch.topic === `ticket:${interaction.user.id}`);
        if (existing) return interaction.reply({ content: `عندك تذكرة مفتوحة بالفعل: ${existing}`, flags: MessageFlags.Ephemeral });
        return interaction.showModal(buildTicketModal());
      }
      if (interaction.customId === 'close_ticket') return closeTicket(interaction);
      if (interaction.customId.startsWith('view_transcript:')) {
        const transcriptId = interaction.customId.split(':')[1];
        const data = getTranscript(transcriptId);
        if (!data) return interaction.reply({ content: 'الترانسكريبت مو موجود، يمكن انحذف.', flags: MessageFlags.Ephemeral });
        const file = new AttachmentBuilder(Buffer.from(data.text, 'utf-8'), { name: `transcript-${data.channelName}.txt` });
        return interaction.reply({ content: `**الوقت${COUNT_EMOJI} **: ${data.closedAt}\n**الذي اغلق التذكرة**: <@${data.closedById || ''}> (${data.closedBy})\n**صاحب التذكرة**: <@${data.ownerId}>\n**الترانسكريبت ${EMAIL_EMOJI} **:`, files: [file], flags: MessageFlags.Ephemeral });
      }
      return;
    }
    if (interaction.isModalSubmit()) {
      if (interaction.customId === 'modal:ticket_open') {
        const q1 = interaction.fields.getTextInputValue('q1');
        const q2 = interaction.fields.getTextInputValue('q2');
        const q3 = interaction.fields.getTextInputValue('q3');
        return createTicket(interaction, q1, q2, q3);
      }
    }
  } catch (err) {
    console.error('Interaction error:', err);
    if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
      await interaction.reply({ content: 'صار خطأ، حاول مره ثانية.', flags: MessageFlags.Ephemeral }).catch(() => {});
    }
  }
});

client.on('messageCreate', async message => {
  try {
    if (message.author.bot) return;
    if (!message.guild) return;
    cacheMessage(message);
    const content = message.content.trim().toLowerCase();
    if (content === '-setup') {
      if (!message.member.permissions.has(PermissionFlagsBits.Administrator)) return;
      await message.delete().catch(() => {});
      const panelChannel = message.guild.channels.cache.get(config.ticketPanelChannel);
      if (panelChannel) await panelChannel.send(buildPanel());
      return;
    }
    if (content === '-testlog') {
      await message.delete().catch(() => {});
      await sendWebhookLog(message.guild, 'مسح-رسائل-لوج', buildValorLog({ title: 'تجربة لوق', color: 0x57F287, targetUser: message.author, executorText: `${message.author}`, reasonText: 'هذا لوق تجربة - إذا شفته معناته اللوقات شغالة' }));
      await message.channel.send('تم ارسال لوق تجربة، رح شف روم مسح-رسائل-لوج').catch(()=>{});
      return;
    }
    if (content === '-done') return handleDone(message);
    await handleReview(message);
  } catch (err) {
    console.error('Message error:', err);
  }
});

client.login(token);
