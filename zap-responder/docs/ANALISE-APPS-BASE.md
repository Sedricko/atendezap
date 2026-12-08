# Reference analysis: WhatAuto 4.69 and AutoResponder for WA 5.3.2

> Apêndice técnico do PROJETO.md (em inglês, gerado da análise dos APKs). Só ideias e organização — nada de código, arte ou nome é copiado.

Purpose: feature and UX reference for our own original app, **Zap Responder**. Nothing here gets copied (code, art, names, exact layout). We only take ideas and the general way the UI is organized.

Method: both uploads were single base APKs, not split bundles. Each was unzipped into its own directory under `ref/`. I dumped the manifest, resources and strings with `aapt2` (pt-BR strings first, pt next, en as the fallback). The dex code was decompiled with jadx 1.5.1 so I could read it; no app code was run. jadx output is in `scratchpad/src_whatauto`, `scratchpad/src_autoresp` and `scratchpad/src_wa_bad`. Raw dumps are in `scratchpad/*.app_strings.txt`, `*.xml.txt` and `ref/*.manifest.txt`/`*.res.txt`.

Neither app uses AccessibilityService, and neither sends media. Both reply **only with text**, through the notification's **RemoteInput** "Reply" action.

---

## 1. WhatAuto (package `com.guibais.whatsauto`)

### 1.1 Navigation and screens
- **HomeActivity** has a MaterialToolbar, a ViewPager2 and a **BottomNavigationView** (`menu/home_bottom_nav`) with three tabs: **Início**, **Contato**, **Ferramentas**.
  - *Início* (`fragment_home`): a large on/off card with a SwitchCompat ("Resposta Automática ATIVADA/DESLIGADA"), a dashboard of counters (`layout_home_dashboard`: "Respostas enviadas", "Contatos alcançados", "Tempo economizado"), "Respostas recentes" (a RecyclerView) and a native ad.
  - *Contato* (`fragment_contact`): who gets replies ("Resposta automática para"): **Todos / Minha lista de contatos… / Exceto minha lista de contatos… / Exceto meus contatos do telefone**. It also holds group options (**Todos os grupos / Minha lista de grupos… / Exceto minha lista de grupos…**) and "Ativar Grupos".
  - *Ferramentas* (`fragment_tools`): a grid/list of feature cards (`layout_features_menu`, from the `features_menu_title` array). The cards are Apps Suportadas, Resposta por Palavra-chave, Resposta da IA, Planilha, Resposta do Menu, Mensagem de Boas-Vindas, Servidor, Test Reply and Notas.
- Overflow menu (`home_menu`): Respostas (history), Mensagem Direta, Não está funcionando?, Tutoriais em vídeo, O que há de novo, Ajuda, Configurações, Atualizar (premium) and Debug.

Activities and what each does:

| Activity / component | Role |
|---|---|
| StartingScreenActivity, Guide | Onboarding steps ("Ative a resposta automática… Defina a mensagem… Nota: não funciona quando você está conversando com a pessoa ou o chat está mudo") |
| DefaultAutoReplyActivity | The main "Texto de resposta automática". Radio choices pick the reply type: Resposta personalizada (keyword), (ChatGPT), (Gemini), (Resposta do servidor), (Responder ao Menu), (Resposta da planilha), or your own text |
| KeywordReplyActivity / KeywordReplyCreateActivity | Keyword-rule list (FAB, SearchView, an on/off Switch, swipe to delete) and its editor |
| MenuReplyActivity / CreateMenuReplyActivity / MenuReplyMoreOptionsActivity | Numbered menu chatbot tree (menu → submenus), reorder ("Mudar a posição do menu"), "Parar Resposta" per option |
| WelcomeMessageActivity | Welcome message for a first contact, repeated every N days |
| ReplyTimeIndexActivity / ReplyTimeActivity | Reply-time policy for each reply type (default, keyword, sheet, menu, submenu) |
| ReplyLimitListActivity | Contacts that hit the max-replies-per-chat cap, with "Limpar Tudo" |
| ReplyHeaderActivity | Reply header and footer |
| GroupSettingsActivity, PickContactActivity, ActivityCountryPick | Group-name list, contact picker, country code picker |
| SpreadSheetActivity, ViewSpreadsheetDataActivity | Google Sheets keyword source (column A = keyword, B = reply), sync interval, "Salvar Respostas na Planilha" |
| AIReplyActivity, AISettingsActivity, AIParametersActivity, TrainAIPromptActivity, AIAddTextPromptActivity, AIDocumentActivity, ManageWebsitesActivity, WebsiteReplyActivity, ScreenshotReplyActivity | ChatGPT/Gemini/DeepSeek: provider, key, model, prompt "Ensinar IA", website/document/screenshot knowledge, history size, parameters |
| ServerActivity | "Resposta do Servidor": URL, custom header, test request, response viewer |
| CloudAPIActivity | WhatsApp Business **Cloud API** (official; token plus phone-number ID) |
| FollowUpMessageActivity / Edit / FollowUpReplyMessageActivity / FollowUpHistoryActivity | Automatic follow-up when the customer doesn't answer |
| TestReplyActivity (+ TestReplyBroadcast) | In-app chat simulator. It posts its own notification (id 333) so the real pipeline runs on it |
| RepliesActivity, StatisticsDetailedMessageActivity, StatisticsPDFActivity, StatisticsDetailedPDFActivity | History and statistics, with a date filter (Hoje/Ontem/7/30 dias) and export to PDF/CSV |
| DirectMessageActivity | Click-to-chat to a number without saving the contact |
| NotesActivity / AddNotesActivity | Quick text snippets to share, with a launcher shortcut |
| BackupRestoreActivity (+ DriveService, BackupRestoreWorker, MenuReplyBackupRestoreService) | Backup to phone or Google Drive, daily auto-backup |
| Settings (PreferenceFragment host), SupportedAppsActivity, NotWorkingActivity, ContactUsActivity, VideoTutorialsActivity, WhatsNew, UpgradeActivity, SubscriptionActivity, DeleteAccountActivity, AppObsolete, PirateVersionActivity, utils.DebugActivity/DebugLogsActivity | Housekeeping |
| WhatsAutoNotificationListener | **The engine** (NotificationListenerService) |
| NotificationClickService, NotificationReceiver | The "replied" summary notification and its tap handling |
| broadcast.AutomaticTurnReceiver, WakeUp (BOOT_COMPLETED), BluetoothService, CheckLastAppOpenedBroadcast | Scheduled on/off, Bluetooth mode, "did you turn it on today?" reminders |
| CloudMessaging (FCM), workers SheetSyncWorker / SpreadsheetSaveReplyWorker / AIText…BackupRestoreWorker | Background sync |

### 1.2 Rules and reply options
**Keyword reply** (`custom_reply` table: `incoming_message, reply_message, incoming_key, match_options, email_alert`)
- Match options, quoted: "**Correspondência Exata**: Se a palavra-chave recebida corresponder exatamente à mensagem recebida…" and "**Contém**: Se uma mensagem recebida… contiver uma das suas palavras-chave…". Several keywords go in one field separated by commas: "Você pode adicionar várias palavras-chave de entrada separadas por vírgula". Matching is case-insensitive.
- Normalization in code: the message is lowercased and `? ! . \n` are stripped. *Exact* compares against each comma-separated key. *Contains* checks for the whole word: `" "+msg+" "` must contain `" "+key+" "`.
- **E-mail alert** per keyword ("Alerta de E-mail"): a Firebase Function e-mails the user whenever that reply is sent.
- The reply text can be a **tag** that switches the reply engine: `(ChatGPT)`, `(Gemini)`, `(Resposta do servidor)`, `(Responder ao Menu)`, `(Não responda)`. This is how a keyword can "hand off" to AI, the server or the menu.
- **Variables** ("Tags de Resposta"): `{nome}`, `{primeiro nome}`, `{sobrenome}`, `{data}` (dd-MM-yyyy), `{hora}` (12/24 h), `{mensagem}` (echoes the incoming text). They are localized and case-insensitive.

**Reply-type order** (inside `onNotificationPosted`):
1. Keyword reply, if enabled.
2. Spreadsheet.
3. A numeric reply while a menu is active is routed to the menu.
4. Welcome message, if this is a new contact or the interval in days has passed.
5. The default reply (or its tag: AI, server, menu).

The header and footer wrap the result.

**Menu reply (chatbot)** (`menu_reply`: `message_type (1=header text, 2=option), message, parent, isStopReply`; `last_reply_menu_message(_from, parent)` stores where each contact is)
- The bot sends a header plus numbered options, optionally as emoji numbers 1️⃣…🔟 ("Opções de Emoji"). It adds "N. Menu Anterior" and "0. Menu Principal" (both on by default).
- A digit reply navigates. A non-digit reply is matched as a keyword inside the menu. "0" goes back to the main menu.
- Invalid choice ("Resposta padrão do menu", on by default) offers three choices: send the main menu, send the same menu again, or send a custom message (default "Desculpe, por favor escolha a opção de menu correta novamente.").
- "**Parar Resposta**" on an option: if the user picks it, stop replying to that chat until the bot is toggled off and on (`stop_reply_recipient` table). This works as "talk to a human".
- Option: "Separate lines" puts a blank line between the header, the list and the navigation options.

**Welcome message**: "Envie uma mensagem de boas-vindas quando alguém lhe enviar uma mensagem pela primeira vez ou a cada N dias." The `welcome_message(name,time)` table records it. The interval is `welcome_message_interval_days` (default 3). Default text: "Bem-vindo, obrigado por me contatar, eu retornarei em breve."

**Reply time / frequency** (a separate policy for each reply type: default, keyword, sheet, menu, submenu)
- "Responder toda vez" (`reply_time_instantly`).
- "Responder uma vez" (`reply_time_once`): "Responda apenas uma vez para a mesma pessoa/grupo até que você ative a resposta automática na próxima vez".
- "Responder e aguardar" (`reply_time_pause`): send once, then pause N seconds, minutes, hours or days per chat. The pause is based on the `last_reply` timestamp.
- "Responder após um atraso" (`reply_time_delay`): `Handler.postDelayed`.
- "Limite de resposta" / "Máx Respostas": the maximum number of replies per chat (default 50). Contacts that hit it are listed in ReplyLimitList.
- "Responder Imediatamente" toggles for keyword and submenu replies, which skip the timer.
- "**Resposta do Bloqueio de Tela**": reply only while the phone is locked (`KeyguardManager.isKeyguardLocked`).

**Filters**: contacts (the four options above, using a phone-contacts or custom list), groups (all / list / except list, matched by group name), supported apps (WhatsApp, WA Business, Telegram, Messenger, Messenger Lite, Instagram, Twitter, LinkedIn, Signal, Meta Business Suite, Viber). It ignores its own messages: `selfDisplayName` is compared with the sender.

**Automatic on/off** (`pref_automatic_turn_on_ff`): scheduled turn-on and turn-off time and days, with an optional sound and an optional "auto-on message". "Telefone Inativo" turns on when the phone is locked and idle. "Modo Bluetooth" turns on when paired to a named device, for example the car.

**AI reply**: ChatGPT (Responses API, model list `gpt-5.x…gpt-4o-mini`), Gemini (`generateContent`, models `gemini-3.x/2.5`) or DeepSeek.
- Per-chat history comes from the `ai_messages` table (`_from, role, message, ai_model, time`). "Quantas mensagens a IA deve lembrar por conversa?" defaults to 10, and there is "Limpar Histórico da IA".
- A per-chat "busy" lock (`ai_wait_time`) means that while a request is in flight, new messages get "Por favor, aguarde…".
- Knowledge sources: text prompts, websites (the AI summarizes the page into the prompt), documents (catalogs, price lists, FAQ), and screenshots (OCR → generated keyword replies).
- Parameters UI: temperature, top_p, max tokens, and so on.

**Server reply**: HTTP POST, form-encoded `app, sender, message, group_name, phone`, plus one custom header (`server_header_name/value`). The response is JSON `{"reply":"…"}`. Timeout 180 s, no retry.

**Follow-up**: if `send_follow_up_message` is on, the app schedules a timer 30 minutes after each reply (the UI text says 1 hour) and sends a reminder ("Olá! Dando seguimento à minha última mensagem.") using the stored notification action. The timer is cancelled when a new message arrives. You can choose all / specific / excluded reply messages. History goes to `follow_up_history(_from,status,time)`.

**Header and footer**: the header defaults to ON, "Resposta Automática", and is bolded as `*text*` on WhatsApp; on other apps it uses Unicode math-bold letters. The footer is optional, italic `_text_`, with an optional newline.

### 1.3 Settings (preference XML keys and defaults)
- `pref_settings`: automatic_on_off (screen), time_delay_category → Reply time, reply_header → ReplyHeaderActivity, backup → BackupRestoreActivity, App security, Display (theme), app_language, share_app.
- `pref_smart_reply`: dont_delay=true ("Resposta Instantânea"), time_delay=false ("Pausar Resposta"), delay_reply ("Resposta Atrasada"), reply_once=false, custom_reply_continously=false, sub_menu_continously, screen_lock_mode.
- `pref_reply_time_index`: default/custom/spreadsheet/menu/sub_menu _reply_time_index, reset, screen_lock_mode.
- `pref_reply_header`: enable_reply_header=true, reply_header_text="Resposta Automática", reply_footer=false, reply_footer_message="Whatauto", reply_footer_new_line.
- `pref_menu_reply_settings`: menu_reply_main_menu=true, menu_reply_previous_menu=true, default_menu_reply=true, default_menu_list=2 (1=main, 2=same, 3=custom), default_menu_message, separate_menu_messages_with_newline, emoji_numbers.
- `pref_menu_reply_more_options`: stop_reply.
- `pref_automatic_turn_on_ff`: automatic_turn_on=false, automatic_turn_off=false, auto_notification=false, automatic_turn_on_message, phone_idle, is_bluetooth_activated, bluetooth_device_name.
- `pref_ai_reply`: ai_reply_option=chatgpt, chatgpt_api_key_preference, gemini_api_key_preference, open_ai_model, gemini_model, pref_train_ai, pref_add_website, documents, AI settings, AI parameters.
- `pref_ai_settings`: chatgpt_previous_message_limit=10, clear_chatgpt_conversation.
- `pref_app_security`: app_lock=false (device credential or biometric).
- `pref_display_theme`: display_theme_list = System / Day / Night.
- `pref_spreadsheet`: save_reply_messages, auto_save_reply_message_time=0 (Off / 15 min / 1 h / 6 h / 12 h / daily).
- `pref_help`: FAQ, Não está funcionando?, Contact us, Telegram, Twitter, App info, Privacy, Delete account.
- Other SharedPreferences keys in code: `service` (master on), `contact_option`, `group_options`, `default_auto_reply_text`, `is_keyword_reply_enabled`, `is_spreadsheet_reply_enabled`, `is_welcome_message_on`, `welcome_message`, `welcome_message_interval_days`, `*_reply_time`, `*_reply_time_delay_timestamp`, `*_reply_message_limit` / `*_max_replies_limit` (default 50), `server_url`, `server_header_name/value`, `openai_apikey`, `gemini_api_key`, `send_follow_up_message`, `follow_up_send_option`, `follow_up_message`, `last_reply_sent_time`, `last_ad_link_sent_time`.

### 1.4 Data storage (Room "Database2" plus a legacy SQLite helper)
`custom_reply`, `menu_reply`, `last_reply_menu_message`, `stop_reply_recipient`, `welcome_message(name,time)`, `reply_limit(_from,time,reply_type)`, `statistics(_from,reply_message,time,packageName)`, `notification(name,message,reply_message,package,time,is_notification_seen)`, `ai_messages`, `ai_wait_time`, `ai_document(title,prompt,mime_type)`, `website(website_name,url,prompt,time)`, `chatgpt_text_prompt`, `follow_up_message`, `follow_up_history`, `spreadsheet_list`, `notes`, `contacts(name,number)`, `group_names`, `direct_logs`, `logs(logs,time)`. Legacy helper tables: `last_reply(message_from,time)` (dedupe and pause), `notification_message` (the "N novas mensagens" summary), `status`.

Backup formats: `WhatsAuto.xls` (keyword replies), `menureply.csv`, `chatgpt_text_prompt.json`, `whatsauto_db_backup.json`, written to phone storage or Google Drive.

### 1.5 Permissions and keeping alive
NotificationListenerService (BIND_NOTIFICATION_LISTENER_SERVICE), POST_NOTIFICATIONS, READ_CONTACTS, RECEIVE_BOOT_COMPLETED (WakeUp), FOREGROUND_SERVICE(+DATA_SYNC) for workers and Drive, WAKE_LOCK, BLUETOOTH(_CONNECT), USE_BIOMETRIC, INTERNET, BILLING and the ad-ID permissions.

There is **no** persistent foreground service for the listener; the app relies on the OS rebinding it. "Não está funcionando?" walks the user through: toggling notification access off and on, enabling the messenger's notifications, battery optimization ("Otimizar bateria"), Xiaomi autostart, and restarting the phone.

### 1.6 Visual style
- Teal Material theme: colorPrimary `#00796B`, primaryDark `#006156`, accent `#009688`. Logo background `#26A69A`. Window `#F9F9F9`, text `#4B4B4B`. Premium accents are orange/amber (`#FB8C00`, `#FFC107`).
- Night mode uses a dark navy palette: primary `#142634`, window `#11202C`.
- The test chat mimics a messenger: background `#E4E0DB`, reply bubble `#DAFFB9`.
- Layout: a BottomNavigation with three tabs, CardViews for the big ON/OFF switch and the feature tiles, RecyclerView lists with "Toque para editar. Deslize para excluir.", FABs on list screens, bottom sheets for info and edit text, and a SearchView on lists.

---

## 2. AutoResponder for WA (package `tkstudio.autoresponderforwa`)

### 2.1 Navigation and screens
- **MainActivity** combines a DrawerLayout, NavigationView, Toolbar and CoordinatorLayout with a **FAB "+"** (add rule). It has an on/off master switch in the toolbar, and its content is the **rule list** (EmptyRecyclerView of CardViews, `rules_list_item`). Each card shows the received pattern, the reply, a label, and a circle on the right that disables the rule. Swipe left deletes ("Deslize para a esquerda para excluir ou toque no círculo à direita para desativar"). Dragging changes order and priority ("Arraste para alterar a ordem/prioridade da regra."). Search is included.
- Drawer (`activity_main_drawer`): Regras, Substituições de resposta, Teste suas regras, Histórico de respostas, Estatísticas, Configurações, Automação (Tasker), Community, Convidar um amigo, Mais apps. A "Premium" item sits at the bottom.
- Main overflow: Test, Search, Import/Export → Importar regras / Exportar regras / Exportar estatísticas / Contatos (CSV) / Respostas enviadas (CSV), Não funciona?, Ajuda.
- Activities: **Rule** (the editor, 2,355 lines), **AnswerReplacements** / **AnswerReplacementsEdit** (user-defined `%variables%`), **TestActivity** (chat simulator with custom/random chat name, choose WA version, choose individual or group test recipients), **ReplyHistory** (filters: WA version, priority only), **Statistics** (charts), **Settings**, **OutputSettings** (global Sheets/webhook logging), **NotWorking** (five-step troubleshooting pager, `fragment_not_working_1..5`), **BatteryActivity**, **Welcome** (onboarding), **AppLockActivity** (device lock or a custom 5-digit PIN), **Pro**, **About**, **LegalNotice**, **Tasker** plus the tasker.* plugin activities, and **RuleShowcases** (a guided coach-mark tour).
- Services and receivers: **NotificationReceiver** (the listener, which also runs as a **specialUse foreground service** with notification id 1337), **TileService** (Quick Settings on/off tile "AR WA"), **widgets.OnOffWidget** (home-screen widget), **wear.WearMessageReceiverService** (Wear OS control), **CancelPendingRepliesReceiver** / **SendImmediatelyReceiver** (actions on the "delayed reply" notification), Tasker **QueryReceiver** / **FireReceiver**, and MyFirebaseMessagingService. Launcher shortcuts and search are declared too.

### 2.2 Rule editor (`rules` table)
Columns:

```
order_id2 REAL, package_names, label, received_message, pattern_matching, reply_message,
multiple_replies, multiple_reply_delay, multiple_reply_delay_max, multiple_reply_delays,
recipients, contacts, ignored_contacts, reply_delay, reply_delay_max, cancel_delays,
specific_times, monday..sunday, prev_rule_timeout, probability, req_screen_off, req_charging,
req_silent, req_do_not_disturb, req_car_mode, priority_alert, pause_type, pause_value,
subrule_of, go_to_rule, show_ad, sheets_out_mode, sheets_out_spreadsheet_id, sheets_out_sheet_name,
sheets_out_columns, webhook_out_mode, webhook_out_url, webhook_out_auth_user, webhook_out_auth_pw,
webhook_out_headers, disabled
```

Editor sections, in screen order:
1. **Mensagem recebida** ("A mensagem recebida que aciona esta resposta"). The match type is a radio group:
   - **Todas**: `*` = all messages ("Responder a todas as mensagens").
   - **Correspondência exata**: "Ignora acentos, letras maiúsculas e minúsculas e espaços redundantes."
   - **Correspondência de similaridade**: Levenshtein distance; the global "Limiar de similaridade" defaults to 50 %.
   - **Correspondência de padrões**: wildcard `*` = anything, `//` = OR. Examples: "*Obrigado responde a 'Obrigado' ou 'Muito obrigado'", "Ei*está?", "*Teste//Teste*" for starts/ends with.
   - **Correspondência de padrões avançada (RegEx)**: Java regex with capture groups usable in the reply as `%capturing_group_1%`. Six built-in examples: numbers, Hi/Hii, ≥10 characters, any 4-digit PIN, Coool, e-mail.
   - **Mensagem de boas-vindas**: "Responde à primeira mensagem que é recebida de um NÃO CONTATO desde que o aplicativo esteja ativo."
   - Internal values: `none`, `normal`, `expert`, `similar`, `welcome`.
2. **Resposta automática**. Special value `###` means "don't reply" (a wildcard to swallow matches). A chip picker inserts answer replacements. **Múltiplas respostas** (up to 25, separated internally by `<#>`) can be sent in sequence or as **Aleatório** (one random reply), with one delay between messages or "Atraso diferente para cada mensagem".
   - Alternative reply sources, each a "Connect…" card: **ChatGPT** (prompt using `1::`/`2::` turns for history, "Resposta de violação da política", "Prefixo de resposta", an error reply), **Gemini**, **Dialogflow ES** (service-account JSON; V2beta1 option; language), **your web server** (webhook with basic auth and headers), **Google Sheets** lookup (spreadsheet ID, sheet name, search column, return column, search value `%message%`, match type exact/contains/wildcard/regex/similarity, reverse direction, a fallback reply, and a template using `%sheet_result%`), and **Tasker** ("Aguardar resposta do Tasker").
3. **Atraso**: random minimum and maximum delay in seconds, plus "Cancelar todas as respostas atrasadas de outras regras para o mesmo contato".
4. **Destinatários**: Indivíduos / Grupos / Ambos, **Contatos específicos** and **Contatos ignorados**. These are comma-separated names or numbers exactly as WA shows them, with a contact picker.
5. **Condições**:
   - Specific times per weekday (text ranges such as "22:30-5:00", "12am-9am,2.30pm-12am", "0-11:30,14:30-24").
   - "Responder apenas se a regra anterior tiver sido executada nos últimos x segundos" (session timeout for submenus).
   - Probability (0–1).
   - Only when the screen is off or locked, charging, silent, Do Not Disturb, or car mode.
6. **Notificação prioritária** for this rule.
7. **Pausar regra por… (por conversa)**: seconds / minutes / hours / days / **messages** / until (time) / forever. "Não repita esta regra em x segundos ou para as próximas x mensagens de um contato." Tracked in the `rule_executed(sender, rule_id, message_count, timestamp)` table.
8. **Submenu / Fluxo de conversação**: child rules (`subrule_of`) only fire right after their parent fired for that contact. "AutoResponder salva a última regra executada para cada contato." Also "**Ir para a regra**" (`go_to_rule`) / "Redirecionar um usuário para um submenu", and "Anterior".
9. **Saída de mensagens** for this rule: log every reply (and every `###` match) to Google Sheets columns and/or a webhook POST. Modes: global / always / never.
- Rule menu: add a label, specific WA versions (package_names), export, reply history for the rule, stats, duplicate, delete.

**Answer replacements (variables)**, in `%name%` format:
- Built-in variables, all with url_encoded variants: `%name%`, `%first_name%`, `%last_name%`, `%chat_name%`, `%message%`, `%message_512%`, `%received_count%`, `%reply_count%`, `%reply_count_contacts/groups/day/overall%`, `%reply_count_<ruleIds>%`, `%prev_message_<ruleIds>_<offset>[_<maxlen>]%`, `%prev_reply_…%`, `%rule_id%`, `%sent_reply%`, `%processing_time%`, `%battery%`, `%app_name%`, `%app_version%`, `%app_url%`.
- Date and time: `%hour%`, `%hour_of_day%`, `%minute%`, `%second%`, `%millisecond%`, `%am/pm%`, `%day_of_week(_short)%`, `%day_of_month%`, `%day_of_year%`, `%week_of_year%`, `%month(_name/_short)%`, `%year(_short)%`, `%countdown_<unix>%`, `%countdown_days_<unix>%`.
- Random: `%rndm_num_a_b%`, `%rndm_abc_N%` (lower/upper/num/ascii/symbol/grawlix/custom_N_A,B,C).
- Custom: user-defined name → text, CSV import/export.

### 2.3 Algorithm (from code)
1. `onNotificationPosted` drops notifications that are ongoing, then queues the work on a single-thread executor (HandlerThread).
2. Package filter: the WA variant chosen in settings (`package_name_simple` = all / com.whatsapp / w4b / GB / custom list), with optional exclusions per version. `multi_user_support` lets it reply to dual-app and work-profile clones.
3. Parsing. WA notifications are parsed by a learned parser (`wa_label_learner` prefs learn localized labels and "(N messages)" suffixes). It builds the chat name, the group participant (`Name @ Group` / `Group: Name`) and the text. It strips control characters, combining diacritics (if `ignore_accents`), redundant spaces and emoji skin tones. On Android 15 it detects the "redacted/sensitive notification" placeholder and warns the user. It also detects missed calls.
4. Global gates: the bot is enabled and not paused (a `paused` file), `dont_reply_if` pattern, global specific and ignored contacts (they override rules), the `ignore_message` / `unignore_message` command keywords that let a contact opt out, and `prevent_repeating_rules` (default OFF; default duration 2 s; anti bot-loop).
5. Rules are evaluated **in `order_id2` order, first match wins**. Submenu children are considered only if the parent was the last rule executed for that contact within the allowed time. Per-rule checks: recipients type, specific or ignored contacts, weekday time window, probability, device conditions, the per-chat pause (`rule_executed`), and package.
6. Reply build: replacements are expanded (`sm.A`). An external source (AI, webhook, Sheets, Dialogflow, Tasker) may replace the text. Multiple replies are split on `<#>`, and the header and footer are added.
7. Send: through the notification's RemoteInput action (the wearable extender is a fallback). Delayed replies are held as "pending replies" with a notification that has **Send now / Cancel** actions. Multiple replies are spaced by their per-message delays.
8. Record: `reply_stats` (package@instance, rule_id, timestamp, contact, is_group, participant, received, reply, multiple_reply_number, priority, received_count, is_test), `contacts` counters (received_count, reply_count, first/last timestamps), the daily counter `reply_count_day`, then the optional Sheets or webhook output and the Tasker event.

**Webhook protocol**: POST JSON

```
{"appPackageName", "messengerPackageName",
 "query": {"sender", "message", "isGroup", "groupParticipant", "ruleId", "isTestMessage"}}
```

Sender is capped at 300 characters and the message at 10,000. The URL field encodes `url<#>user<#>pw<##>Header<#>Value`, and header values may use replacements. The response is `{"replies":[{"message":"…","delay":s,"delayMax":s}, …]}` or `{"error": "…"}`. Timeout 150 s.

### 2.4 Settings (`pref_general`, keys and defaults)
- Gerencie suas assinaturas.
- **Versão do WA**: package_name_simple=`all2`, package_name (custom), multi_user_support=true, disable_package_name (multi-select), clear_specific_versions.
- **Notificações**: show_notifications=true ("Seja notificado quando o aplicativo responder"), show_priority_notifications=true, show_pending_notifications=true (cancellable delayed replies), notification_settings.
- **Geral**: applock=false, applock_custom=false (5-digit PIN), disable_swipe_to_delete=false, reply_header, reply_footer, ignore_accents=true, dont_reply_if (pattern), specific_contacts / ignored_contacts (override rules), reply_delay / reply_delay_max (override), prevent_repeating_rules=false, prevent_repeating_rules_duration=2, similarity_confidence_score=50.
- **Automação**: ignore_message ("Receber mensagem para ignorar contato (ou #IDdaRegra)"), unignore_message.
- **Saída de mensagens**: output_settings (default Sheets and webhook logging for every rule).
- **Regras (defaults for new rules)**: default_receivers=`b` (both), default_specific_contacts, default_ignored_contacts, default_reply_delay, default_reply_delay_max.
- Other: `enabled` (master), free-reply counters, `reply_count_contact/group/day`.

### 2.5 Statistics screen
Range chips (7/14/30/90/365 days, all time, custom), KPI tiles (Total de respostas, Respostas hoje, Contatos únicos, Taxa de resposta, Tempo economizado, Sequência de dias, Regras ativas), line chart "Respostas por dia", bar charts by hour and by weekday, pie chart by app, "Indivíduos vs. grupos", an activity **heatmap**, and top rules, top contacts and top triggers. Built with MPAndroidChart plus a custom HeatmapView.

### 2.6 Permissions and keeping alive
- NotificationListenerService, **FOREGROUND_SERVICE_SPECIAL_USE** (the listener promotes itself to a foreground service; it also trims the app's own notifications to 45), POST_NOTIFICATIONS, READ_CONTACTS, READ_BASIC_PHONE_STATE, WAKE_LOCK, USE_BIOMETRIC, INTERNET, BILLING / CHECK_LICENSE, ad-ID and a Huawei settings permission. There is no boot receiver; the listener is rebound by the OS.
- Quick Settings tile, widget, Wear OS and Tasker/MacroDroid plugin (events, actions, conditions).
- NotWorking, five steps:
  1. Toggle notification access.
  2. Battery and autostart (links dontkillmyapp.com; disable scheduled auto-restart).
  3. The WA notification must be visible and repliable. It can't reply while that chat is open. WA Web delays notifications.
  4. Android 15 sensitive-content redaction.
  5. Start with simple rules, update the apps, mark chats as read.

### 2.7 Visual style
- Dark green primary `#065642` (dark `#054030`), bright green accent `#41D73A`.
- Pure white or black backgrounds (true-black night theme).
- Test chat: my bubble `#C8FFCF`, other `#FFFFFF`, send button `#00887B`.
- Pro gradients from green to cyan (`#25FA90` → `#15BDD3`).
- Layout: drawer navigation, a single FAB, rule CardViews, a long scrolling editor made of CardView sections (11 cards, RadioGroups, CheckBoxes with info "i" buttons explaining each option), chips for variables, and a coach-mark tour over the editor.

---

## 3. Comparison

| Aspect | WhatAuto | AutoResponder |
|---|---|---|
| Navigation | Bottom nav (Home / Contacts / Tools) and feature tiles | Drawer, rule list and FAB |
| Mental model | Many separate features (default reply + keywords + menu + welcome + AI…) | One generic **Rule** (match → reply → filters → conditions → flow) |
| Match types | Exact, Contains (comma keywords) | All `*`, Exact (accent/space-insensitive), Similarity %, Wildcard `*` and `//`, RegEx with capture groups, Welcome (first message from a non-contact) |
| Multiple / random replies | No (one text) | Up to 25, sequential or random, per-message delays |
| Variables | 6 (`{nome}` …) | ~60 `%vars%` plus user-defined replacements |
| Frequency control | Per reply type: every time / once / pause N / delay N; max replies per chat | Per rule: pause N s/min/h/d/messages/until/forever; global anti-repeat; random min/max delay; cancel other pending replies |
| Flows | Numbered menu tree with back/main/invalid handling and "stop reply" | Submenu rules plus go-to-rule plus session timeout (prev_rule_timeout) |
| Contacts filter | All / list / except list / except phone contacts; groups all/list/except | Individuals/groups/both; specific/ignored per rule plus global; opt-out keyword |
| Schedule | App auto on/off by time, idle, Bluetooth | Per-rule weekday time ranges; device-state conditions |
| AI / external | ChatGPT, Gemini, DeepSeek with history; website/doc/screenshot knowledge; simple server `{"reply"}` | ChatGPT, Gemini, Dialogflow, JSON webhook with multiple replies and delays, Sheets lookup, Tasker |
| Logging | Statistics, PDF/CSV export, e-mail alert per keyword | reply_stats, rich statistics dashboard, CSV export, Sheets/webhook output logging |
| Test | Simulator chat (posts a real notification) | Simulator chat with group or individual and a chosen name |
| Keep-alive | OS rebind, guides, boot receiver | Foreground-service listener, tile, widget, guides |
| Backup | .xls/.csv/.json to phone or Drive, daily auto | Rule and replacement CSV import/export (option to keep IDs) |
| Theme | Teal Material, navy dark | Deep green and lime, true-black dark |

---

## 4. Ideas worth adopting (ranked for a single-user WhatsApp auto-responder)
1. **A single generic Rule model** (AutoResponder style) with an **ordered list, drag to reorder priority, first match wins**, and an enable circle and label on each card. This is simpler to build and more powerful than separate features.
2. **Match types**: All (`*`), Exact (ignore case, accents, extra spaces, trailing `?!.`), Contains with comma keywords (WhatAuto's whole-word check), Wildcard `*` / OR `//`, Regex (advanced), and "first message / welcome".
3. **Per-chat cooldown**: reply once per X minutes/hours/days **or per N messages**, plus "reply only once until reset" and a **max replies per chat** cap with a list to reset. This is the core anti-annoyance and anti-loop control.
4. **Pause when I reply manually / anti bot-loop guard**: neither app has a true manual-reply detector, but both mitigate loops (`prevent_repeating_rules`, `selfDisplayName` check). We should ignore our own messages and stop for X minutes after the user types in that chat. This one is new for us.
5. **Variables** with an insert-chip picker: `{nome}`, `{primeiro_nome}`, `{data}`, `{hora}`, `{mensagem}`, `{dia_semana}`, plus user-defined snippets (AutoResponder's answer replacements).
6. **Multiple replies** (sequential with delay) and **random reply** out of N, to keep replies from sounding robotic.
7. **Reply delay** (fixed or a random range) and a **pending-reply notification with "Enviar agora / Cancelar"**. "Cancel other pending replies for this contact" goes with it.
8. **Schedule**: per-rule weekday and time ranges ("fora do horário comercial"), plus whole-app auto on/off by time. Optional device conditions: screen locked, DND, car mode or Bluetooth device.
9. **Contacts and groups filter**: individuals / groups / both; specific or ignored lists with a contact picker; "except my phone contacts" (strangers only) and "only phone contacts".
10. **Menu / flow**: numbered options (optional emoji digits), "0 = menu principal", "voltar", an invalid-option reply, a session timeout, and a "**falar com humano**" option that stops the bot for that chat.
11. **Test simulator chat** inside the app that runs the real engine (WhatAuto posts its own notification, which is a clever approach), with a choice of individual or group and the sender name.
12. **"Não está funcionando?" diagnostics wizard**: notification access, battery optimization, OEM autostart, "chat open = no notification", Android 15 sensitive notifications, WA Web delay.
13. **Keep-alive**: the listener as a foreground service with a low-priority ongoing notification, a **Quick Settings tile** and a home widget for on/off, and a reminder "você ligou a resposta automática hoje?".
14. **History and statistics**: a log table (contact, group, rule, received, reply, time, app), a home dashboard (replies today, unique contacts, time saved), and filters (today / 7 / 30 days). CSV export.
15. **Backup and restore** of rules (JSON or CSV), with optional auto-backup, and import that either adds or replaces.
16. Header and footer (optional; WA formatting `*bold*` and `_italic_`), with the default OFF. WhatAuto defaults the header ON, which we will not do.
17. Optional integrations later: a webhook (AutoResponder's JSON contract is a good model, including `replies[]` with per-message `delay`), AI reply with per-chat history and a "busy" lock, and Sheets lookup.
18. App lock (biometric or device credential), dark mode, and a coach-mark tour of the rule editor.

## 5. Do NOT adopt (bypasses WhatsApp limits/anti-spam, or hurts privacy/trust)
- **Appending ads or promo links to the user's outgoing replies** (WhatAuto free tier adds a remote-config `ad_link` to a reply at most hourly; AutoResponder "free replies" adds an app link when the quota runs out). This is spam from the user's account.
- **Modded WhatsApp clients** (GB WhatsApp package support in AutoResponder). They violate WhatsApp ToS and put accounts at risk of bans.
- **Unsolicited automatic follow-ups** ("Mensagem de Acompanhamento" sent 30–60 min after no answer), and anything bulk or broadcast-like. This is the pattern WhatsApp's anti-spam targets. At most, offer a manual reminder.
- **Randomized delays sold as a way to "look human" and evade detection**. A delay for UX reasons is fine; we won't market it as evasion, and we keep conservative per-chat caps.
- **Disabling anti-loop protection** (AutoResponder warns that turning off "Impedir regras de repetição" can cause bot-to-bot message storms). Keep a hard cooldown that can't be disabled.
- **Workarounds for Android 15 "sensitive notification" redaction** (their help points to a granting procedure). This is an OS privacy protection; we will only explain the limitation.
- **Sending users' message content to third-party servers by default** (Firebase analytics events with message metadata, AI/Sheets/webhook). Any cloud feature must be opt-in, clearly disclosed, and use the user's own key or server.
- **E-mail alerts relayed through the vendor's cloud function** (WhatAuto sends reply content to its backend to e-mail it). Not needed for a single user; use a local notification instead.
- Anti-piracy and "obsolete version" kill switches, rewarded ads that unlock features, and the "debug remove premium" pattern. These are business mechanics, not features.
