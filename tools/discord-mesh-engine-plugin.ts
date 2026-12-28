// Плагин Shiokaze Discord Mesh для движка Kazusa.
// Устанавливается tools/discord-mesh-install.mjs в src/discord-mesh/plugin.ts.
// Не создаёт копий сознания: инструменты работают с существующими агентами,
// Messaging, Perception и памятью Kazusa.
import type {
  OpenClawPluginApi,
  OpenClawPluginToolContext,
} from "openclaw/plugin-sdk/core";
import { existsSync } from "node:fs";
import path from "node:path";
import { characterName } from "../identity.ts";
import { readStickers, stickerText } from "../stickers/stickers.ts";
import { readAs } from "../messaging/conversations.ts";
// @ts-expect-error — рантайм-модуль .mjs копируется установщиком рядом с плагином
import { startMeshRuntime } from "./service.mjs";
// @ts-expect-error — рантайм-модуль .mjs копируется установщиком рядом с плагином
import { TOOL_NAMES } from "./policy.mjs";

interface MeshDeps {
  readonly messaging: any;
  readonly perception: { receive(agentId: string, stimulus: any): Promise<void> };
  readonly clock: { time(): number };
  readonly decide?: any;
  readonly roster: () => Set<string>;
  readonly config: () => any;
  readonly workspaceDir: (agentId: string) => string;
  /** Текущее занятие героини из Taskman (сон/занятость) для выбора кандидатов. */
  readonly task?: (agentId: string) => Promise<any>;
  /** Симулируется ли героиня собственной моделью (сцена/роль). */
  readonly simulated?: (agentId: string) => Promise<boolean>;
  readonly token?: string;
  readonly logger?: (message: string) => void;
}

interface Runtime {
  readonly service: any;
  readonly gateway: any;
  readonly assetServer?: { close(): Promise<void> } | null;
  readonly unsubscribe?: () => void;
}

interface RuntimeCell {
  runtime: Runtime | null;
  starting: Promise<Runtime> | null;
  serviceRef: any;
  owner: symbol | null;
}

const RUNTIME_CELL = Symbol.for("shiokaze.discordMesh.runtime");
function runtimeCell(): RuntimeCell {
  const scope = globalThis as unknown as Record<symbol, RuntimeCell | undefined>;
  return (scope[RUNTIME_CELL] ??= { runtime: null, starting: null, serviceRef: null, owner: null });
}

const TOOL_DEFS: ReadonlyArray<{
  readonly name: string;
  readonly label: string;
  readonly description: string;
  readonly parameters: any;
}> = [
  {
    name: "create_group_chat",
    label: "Create Group Chat",
    description:
      "Создать групповую беседу в Discord (личная ветка #общий). По умолчанию она закрытая: участники входят только по приглашению. Явно открытая (open: true) доступна тренерам без приглашения. Название придумай само.",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string", description: "Название беседы, до 80 знаков" },
        members: {
          type: "array",
          items: { type: "string" },
          description: "Необязательно: кого сразу пригласить (id или имя героини)",
        },
        open: {
          type: "boolean",
          description: "Необязательно: true — явно открытая группа для тренеров; по умолчанию false (только по приглашению)",
        },
      },
      required: ["title"],
      additionalProperties: false,
    },
  },
  {
    name: "invite_character",
    label: "Invite Character",
    description:
      "Пригласить другую героиню в беседу. Она получит приглашение и сама решит, принять его или отклонить.",
    parameters: {
      type: "object",
      properties: {
        character: { type: "string", description: "id или имя героини" },
        chat_id: { type: "string", description: "Беседа; по умолчанию текущая активная" },
      },
      required: ["character"],
      additionalProperties: false,
    },
  },
  {
    name: "invite_player",
    label: "Invite Player",
    description:
      "Отправить тренеру-игроку адресное приглашение с кнопками в закрытую беседу. Для invitation-only беседы это единственный способ открыть тренеру доступ; в явно открытую группу он может войти и сам.",
    parameters: {
      type: "object",
      properties: {
        trainer: { type: "string", description: "id тренера (trainer_...) или его имя" },
        chat_id: { type: "string", description: "Беседа; по умолчанию текущая активная" },
      },
      required: ["trainer"],
      additionalProperties: false,
    },
  },
  {
    name: "accept_invitation",
    label: "Accept Invitation",
    description: "Принять приглашение в групповую беседу и войти в неё.",
    parameters: {
      type: "object",
      properties: {
        invitation_id: { type: "string", description: "id приглашения; необязательно" },
        chat_id: { type: "string", description: "Беседа из приглашения; необязательно" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "decline_invitation",
    label: "Decline Invitation",
    description: "Отклонить приглашение в групповую беседу.",
    parameters: {
      type: "object",
      properties: {
        invitation_id: { type: "string", description: "id приглашения; необязательно" },
        chat_id: { type: "string", description: "Беседа из приглашения; необязательно" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "leave_group_chat",
    label: "Leave Group Chat",
    description: "Выйти из групповой беседы. Из общего чата выйти нельзя, только переключиться в него.",
    parameters: {
      type: "object",
      properties: { chat_id: { type: "string", description: "Беседа; по умолчанию активная" } },
      additionalProperties: false,
    },
  },
  {
    name: "switch_chat",
    label: "Switch Chat",
    description: "Переключить внимание на беседу (или вернуться в общий чат: chat_id = \"общий\").",
    parameters: {
      type: "object",
      properties: { chat_id: { type: "string", description: "chat_id, название или «общий»" } },
      required: ["chat_id"],
      additionalProperties: false,
    },
  },
  {
    name: "discord_send_message",
    label: "Discord Send Message",
    description:
      "Написать сообщение в текущую активную беседу Discord (или в указанную chat_id). Это отдельный инструмент Discord; штатный send_message Kazusa остаётся для личных чатов и direct-адресов. Необязательно отвечать на каждое сообщение.",
    parameters: {
      type: "object",
      properties: {
        text: { type: "string", description: "Текст сообщения, до 1000 знаков" },
        chat_id: { type: "string", description: "Беседа; по умолчанию активная" },
      },
      required: ["text"],
      additionalProperties: false,
    },
  },
  {
    name: "send_sticker",
    label: "Send Sticker",
    description: "Отправить один из своих личных стикеров в текущую или указанную беседу.",
    parameters: {
      type: "object",
      properties: {
        sticker: { type: "string", description: "Имя личного стикера" },
        chat_id: { type: "string", description: "Беседа; по умолчанию активная" },
      },
      required: ["sticker"],
      additionalProperties: false,
    },
  },
  {
    name: "get_chat_members",
    label: "Get Chat Members",
    description: "Посмотреть состав беседы (только если ты в ней состоишь).",
    parameters: {
      type: "object",
      properties: { chat_id: { type: "string", description: "Беседа; по умолчанию активная" } },
      additionalProperties: false,
    },
  },
  {
    name: "get_unread_messages",
    label: "Get Unread Messages",
    description: "Прочитать непрочитанные сообщения беседы и отметить их прочитанными.",
    parameters: {
      type: "object",
      properties: { chat_id: { type: "string", description: "Беседа; по умолчанию активная" } },
      additionalProperties: false,
    },
  },
  {
    name: "rename_group_chat",
    label: "Rename Group Chat",
    description: "Переименовать групповую беседу (любая участница может предложить новое название).",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string", description: "Новое название, до 80 знаков" },
        chat_id: { type: "string", description: "Беседа; по умолчанию активная" },
      },
      required: ["title"],
      additionalProperties: false,
    },
  },
  {
    name: "archive_group_chat",
    label: "Archive Group Chat",
    description: "Закрыть и архивировать групповую беседу (может только её создательница).",
    parameters: {
      type: "object",
      properties: { chat_id: { type: "string", description: "Беседа; по умолчанию активная" } },
      additionalProperties: false,
    },
  },
];

export function registerDiscordMesh(api: OpenClawPluginApi, deps: MeshDeps): void {
  const warn = (message: string): void => {
    if (deps.logger) deps.logger(message);
    else api.logger.warn(`Discord Mesh: ${message}`);
  };
  // OpenClaw регистрирует плагин несколько раз в процессе: рантайм и бот
  // должны быть одни на процесс, иначе появится второй Gateway.
  const cell = runtimeCell();
  const owner = Symbol("discord-mesh-registration");
  /** Служебные объявления Kazusa (join/leave) не публикуем в Discord как реплики. */
  let suppressNotices = 0;
  let disposed = false;

  const chatSession = (chatId: string): string => `chat:group:${String(chatId).replace(/^group:/, "")}`;
  const activeRoster = (): Set<string> => {
    const set = new Set<string>(deps.roster());
    const linked = cell.serviceRef?.state?.links?.trainerToDiscord ?? {};
    for (const id of Object.keys(linked)) set.add(id);
    return set;
  };
  const assertCurrent = (): void => {};

  const makeKernel = () => {
    const messaging = deps.messaging;
    let generalId: string | null = null;

    const joinOpen = async (chatId: string, participantId: string): Promise<void> => {
      await messaging.setJoinable(chatId, true);
      suppressNotices += 1;
      let failure: unknown = null;
      try {
        await messaging.manageChat(
          participantId,
          { action: "join", sessionKey: chatSession(chatId) },
          assertCurrent,
          activeRoster,
        );
      } catch (error: unknown) {
        failure = error;
      } finally {
        suppressNotices = Math.max(0, suppressNotices - 1);
        // Закрытие группы обязательно: ошибка здесь всплывает наверх, а не глотается.
        await messaging.setJoinable(chatId, false);
      }
      if (failure) throw failure;
    };

    /**
     * Добавляет участников в уже созданную открытую группу без служебных
     * уведомлений о вступлении (нужно для общего чата на 26 героинь и тренеров).
     * Использует канонические методы Messaging текущей версии Kazusa; если их
     * нет, откатывается к обычному manageChat join.
     */
    const addSilently = async (chatId: string, memberIds: readonly string[]): Promise<void> => {
      const members = [...(await messaging.membersOf(chatId))];
      const wanted = memberIds.filter((id) => !members.includes(id));
      if (!wanted.length) return;
      if (typeof messaging.saveChat === "function" && typeof messaging.projectChats === "function" && messaging.chats?.get?.(chatId)) {
        const chat = messaging.chats.get(chatId);
        const updated = {
          ...chat,
          members: [...new Set([...chat.members, ...wanted])].sort(),
          needsProjection: true,
        };
        await messaging.saveChat(updated, assertCurrent);
        await messaging.projectChats();
        await messaging.flushLedgers?.();
        return;
      }
      for (const id of wanted) {
        try {
          await joinOpen(chatId, id);
        } catch (error: unknown) {
          warn(`не удалось включить ${id} в беседу: ${String(error)}`);
        }
      }
    };

    return {
      async ensureGeneral(ids: string[], preferredId?: string | null): Promise<string> {
        // После рестарта Kazusa у группы уже есть сохранённый id: не создаём
        // вторую «общую» беседу, а дополняем состав и закрываем joinable.
        const existingId = preferredId && (await messaging.hasChat(preferredId)) ? preferredId : generalId;
        if (existingId && (await messaging.hasChat(existingId))) {
          generalId = existingId;
          await addSilently(existingId, ids);
          await messaging.setJoinable(existingId, false);
          return existingId;
        }
        const chatId: string = await messaging.createOpenGroup("общий");
        generalId = chatId;
        try {
          await addSilently(chatId, ids);
        } finally {
          // Даже при сбое добавления группа не должна остаться открытой для всех.
          if (await messaging.hasChat?.(chatId)) await messaging.setJoinable(chatId, false).catch(() => {});
        }
        await messaging.setJoinable(chatId, false);
        return chatId;
      },
      async members(chatId: string): Promise<string[]> {
        return [...(await messaging.membersOf(chatId))];
      },
      async createChat(actorId: string, title: string): Promise<string> {
        const chatId: string = await messaging.createOpenGroup(title);
        try {
          await addSilently(chatId, [actorId]);
        } finally {
          if (await messaging.hasChat?.(chatId)) await messaging.setJoinable(chatId, false).catch(() => {});
        }
        await messaging.setJoinable(chatId, false);
        return chatId;
      },
      async addMember(chatId: string, memberId: string): Promise<void> {
        const members = await messaging.membersOf(chatId);
        if (members.includes(memberId)) return;
        // В общий чат и тренеров добавляем без служебного шума; героини в
        // групповых беседах входят обычным путём (с событием для участников).
        if (chatId === generalId || memberId.startsWith("trainer_")) {
          await addSilently(chatId, [memberId]);
        } else {
          await joinOpen(chatId, memberId);
        }
      },
      async leave(chatId: string, memberId: string): Promise<void> {
        const members = await messaging.membersOf(chatId);
        if (!members.includes(memberId)) return;
        suppressNotices += 1;
        try {
          await messaging.manageChat(memberId, { action: "leave", sessionKey: chatSession(chatId) }, assertCurrent, activeRoster);
        } finally {
          suppressNotices = Math.max(0, suppressNotices - 1);
        }
      },
      async rename(actorId: string, chatId: string, title: string): Promise<void> {
        await messaging.manageChat(actorId, { action: "rename", sessionKey: chatSession(chatId), title }, assertCurrent, activeRoster);
      },
      async readUnread(actorId: string, chatId: string): Promise<any[]> {
        const opened = await messaging.readChat(actorId, chatSession(chatId), assertCurrent);
        return opened?.lines ?? [];
      },
      async sendMessage(actorId: string, chatId: string, text: string, { requestId }: { requestId: string }): Promise<{ messageId: string }> {
        const config = deps.config();
        const senderName = await characterName(api, config, actorId);
        const result = await messaging.speak(
          actorId, senderName,
          { sessionKey: chatSession(chatId), messages: [{ text }], requestId },
          assertCurrent, activeRoster,
        );
        return { messageId: result?.messageIds?.[0] ?? requestId };
      },
      async sendSticker(actorId: string, chatId: string, stickerName: string, { requestId }: { requestId: string }): Promise<{ messageId: string }> {
        const config = deps.config();
        const senderName = await characterName(api, config, actorId);
        const workspace = deps.workspaceDir(actorId);
        const set = readStickers(workspace);
        const sticker = set.stickers.get(stickerName);
        if (!sticker) throw new Error(`У тебя нет стикера «${stickerName}»`);
        const result = await messaging.speak(
          actorId, senderName,
          {
            sessionKey: chatSession(chatId),
            messages: [{ text: stickerText(senderName, sticker), type: "sticker", sticker: { name: sticker.name, v: sticker.version } }],
            requestId,
          },
          assertCurrent, activeRoster,
        );
        return { messageId: result?.messageIds?.[0] ?? requestId };
      },
      async onPlayerMessage({ chatId, trainerId, trainerName, text, discordMessageId }: { chatId: string; trainerId: string; trainerName: string; text: string; discordMessageId: string }): Promise<void> {
        await messaging.send(
          trainerId, trainerName,
          { sessionKey: chatSession(chatId), text, requestId: `discord:${discordMessageId}` },
          assertCurrent, activeRoster, true,
        );
      },
      async notifyInvitation(targetId: string, info: { inviteId: string; chatId: string; title: string; inviterId: string; inviterName: string }): Promise<void> {
        try {
          await deps.perception.receive(targetId, {
            id: `discord-invite:${info.inviteId}`,
            sessionKey: `agent:${targetId}:tasks`,
            sender: info.inviterId,
            senderName: info.inviterName,
            text: `${info.inviterName} приглашает тебя в беседу «${info.title}» (${chatSession(info.chatId)}). Прими приглашение инструментом accept_invitation или отклони decline_invitation.`,
            timestamp: deps.clock.time(),
            idle: true,
            resume: true,
          });
        } catch (error: unknown) {
          warn(`не удалось уведомить ${targetId} о приглашении: ${String(error)}`);
        }
      },
    };
  };

  const ensureRuntime = async (): Promise<Runtime> => {
    if (cell.runtime) return cell.runtime;
    if (cell.starting) return cell.starting;
    cell.starting = (async () => {
      const configPath = process.env.SHIOKAZE_DISCORD_CONFIG;
      if (!configPath) throw new Error("Discord-мессенджер не настроен: задайте SHIOKAZE_DISCORD_CONFIG на .local/discord-mesh.json");
      if (!existsSync(configPath)) throw new Error(`Конфигурация Discord-мессенджера не найдена: ${configPath}`);
      const token = deps.token ?? process.env.SHIOKAZE_DISCORD_TOKEN ?? process.env.DISCORD_TOKEN;
      if (!token) throw new Error("Не задан токен: SHIOKAZE_DISCORD_TOKEN (или DISCORD_TOKEN). Токен не хранится в проекте.");
      const bridge = await startMeshRuntime({
        configPath: path.resolve(configPath),
        token,
        kernel: makeKernel(),
        decide: deps.decide,
        logger: warn,
      });
      if (disposed) {
        // Регистрация закрылась, пока Gateway подключался: не оставляем
        // работающий рантайм-сироту и не кешируем его для следующих регистраций.
        bridge.service?.close?.().catch?.(() => {});
        bridge.assetServer?.close?.().catch?.(() => {});
        bridge.gateway?.close?.().catch?.(() => {});
        throw new Error("Регистрация плагина закрыта во время запуска Discord-мессенджера");
      }
      cell.serviceRef = bridge.service;
      cell.owner = owner;
      // Единый выбор кандидатов на немедленную реакцию в Mesh-беседах:
      // Messaging пишет общую историю всем, а Perception получает стимул
      // только для 0..2 выбранных героинь. В direct-чатах Kazusa шлюз не вмешивается.
      if (typeof deps.messaging.setNotifyGate === "function") {
        deps.messaging.setNotifyGate(async (delivery: any, copy: any) => {
          try {
            return await bridge.service.shouldNotifyNow(delivery, copy?.agentId, {
              isSimulated: deps.simulated,
              task: deps.task,
            });
          } catch (error: unknown) {
            // Fail closed: история уже сохранена, но без принудительного хода.
            warn(`выбор кандидатов не удался: ${String(error)}`);
            return false;
          }
        });
      } else {
        warn("Messaging.setNotifyGate не найден: установите совместимый патч движка (discord-mesh-install)");
      }
      const unsubscribe = deps.messaging.onAnyEvent((event: any) => {
        if (event?.type !== "message") return;
        const d = event.delivery;
        if (!d) return;
        if (d.params?.type === "action" && suppressNotices > 0) return;
        bridge.service.onKernelMessage({
          id: d.id,
          chatId: d.chatId,
          sender: d.sender,
          senderName: d.senderName,
          text: d.params?.type === "action" ? readAs(d.params) : d.params?.text,
          type: d.params?.type,
          sticker: d.params?.sticker?.name,
          byPlayer: Boolean(d.byPlayer),
        }).catch((error: unknown) => warn(`публикация в Discord: ${String(error)}`));
      });
      cell.runtime = {service: bridge.service, gateway: bridge.gateway, assetServer: bridge.assetServer, unsubscribe};
      return cell.runtime;
    })();
    try {
      return await cell.starting;
    } catch (error) {
      cell.starting = null;
      throw error;
    }
  };

  api.on("gateway_start", () => {
    ensureRuntime().catch((error: unknown) => warn(`запуск отложен: ${String(error)}`));
  });
  api.lifecycle.onDispose?.(() => {
    disposed = true;
    // Закрывает общий рантайм только та регистрация, которая его запустила.
    if (cell.owner !== owner) return;
    try { deps.messaging.setNotifyGate?.(undefined); } catch {}
    cell.runtime?.unsubscribe?.();
    const closing = cell.runtime?.service?.close?.();
    if (closing && typeof closing.catch === "function") closing.catch(() => {});
    cell.runtime?.assetServer?.close?.().catch(() => {});
    cell.runtime?.gateway?.close?.().catch(() => {});
    cell.runtime = null;
    cell.starting = null;
    cell.serviceRef = null;
    cell.owner = null;
  });

  api.registerTool(
    {
      contextVersion: 2,
      create: (context: OpenClawPluginToolContext) =>
        TOOL_DEFS.map((def) => ({
          name: def.name,
          label: def.label,
          description: def.description,
          parameters: def.parameters,
          async execute(_toolCallId: string, input: unknown) {
            if (!context.agentId) throw new Error("Инструмент доступен только в контексте героини Kazusa.");
            context.assertInvocationCurrent?.();
            const agentId = context.agentId;
            const live = await ensureRuntime();
            const result = await live.service.tool(agentId, def.name, (input ?? {}) as Record<string, unknown>);
            return {
              content: [{ type: "text" as const, text: JSON.stringify(result) }],
              details: result,
            };
          },
        })),
    },
    { names: [...(TOOL_NAMES as string[])] },
  );
}
