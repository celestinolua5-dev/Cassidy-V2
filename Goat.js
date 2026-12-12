/**
 * @author NTKhang
 * ! The source code is written by NTKhang, please don't change the author's name everywhere. Thank you for using
 * ! Official source code: https://github.com/ntkhang03/Goat-Bot-V2
 * ! If you do not download the source code from the above address, you are using an unknown version and at risk of having your account hacked
 *
 * English:
 * ! Please do not change the below code, it is very important for the project.
 * It is my motivation to maintain and develop the project for free.
 * ! If you change it, you will be banned forever
 * Thank you for using
 *
 * Vietnamese:
 * ! Vui lòng không thay đổi mã bên dưới, nó rất quan trọng đối với dự án.
 * Nó là động lực để tôi duy trì và phát triển dự án miễn phí.
 * ! Nếu thay đổi nó, bạn sẽ bị cấm vĩnh viễn
 * Cảm ơn bạn đã sử dụng
 */

process.on('unhandledRejection', error => console.log(error));
process.on('uncaughtException', error => console.log(error));

const axios = require("axios");
const fs = require("fs-extra");
const { execSync } = require('child_process');
const log = require('./logger/log.js');
const path = require("path");

process.env.BLUEBIRD_W_FORGOTTEN_RETURN = 0; // Disable warning: "Warning: a promise was created in a handler but was not returned from it"

function validJSON(pathDir) {
	try {
		if (!fs.existsSync(pathDir))
			throw new Error(`File "${pathDir}" not found`);
		execSync(`npx jsonlint "${pathDir}"`, { stdio: 'pipe' });
		return true;
	}
	catch (err) {
		let msgError = err.message;
		msgError = msgError.split("\n").slice(1).join("\n");
		const indexPos = msgError.indexOf("    at");
		msgError = msgError.slice(0, indexPos != -1 ? indexPos - 1 : msgError.length);
		throw new Error(msgError);
	}
}

const { NODE_ENV } = process.env;
const dirConfig = path.normalize(`${__dirname}/config${['production', 'development'].includes(NODE_ENV) ? '.dev.json' : '.json'}`);
const dirConfigCommands = path.normalize(`${__dirname}/configCommands${['production', 'development'].includes(NODE_ENV) ? '.dev.json' : '.json'}`);
const dirAccount = path.normalize(`${__dirname}/account${['production', 'development'].includes(NODE_ENV) ? '.dev.txt' : '.txt'}`);

for (const pathDir of [dirConfig, dirConfigCommands]) {
	try {
		validJSON(pathDir);
	}
	catch (err) {
		log.error("CONFIG", `Invalid JSON file "${pathDir.replace(__dirname, "")}":\n${err.message.split("\n").map(line => `  ${line}`).join("\n")}\nPlease fix it and restart bot`);
		process.exit(0);
	}
}
const config = require(dirConfig);
if (config.whiteListMode?.whiteListIds && Array.isArray(config.whiteListMode.whiteListIds))
	config.whiteListMode.whiteListIds = config.whiteListMode.whiteListIds.map(id => id.toString());
const configCommands = require(dirConfigCommands);

global.GoatBot = {
	startTime: Date.now() - process.uptime() * 1000, // time start bot (ms)
	commands: new Map(), // store all commands
	eventCommands: new Map(), // store all event commands
	commandFilesPath: [], // [{ filePath: "", commandName: [] }
	eventCommandsFilesPath: [], // [{ filePath: "", commandName: [] }
	aliases: new Map(), // store all aliases
	onFirstChat: [], // store all onFirstChat [{ commandName: "", threadIDsChattedFirstTime: [] }}]
	onChat: [], // store all onChat
	onEvent: [], // store all onEvent
	onReply: new Map(), // store all onReply
	onReaction: new Map(), // store all onReaction
	onAnyEvent: [], // store all onAnyEvent
	config, // store config
	configCommands, // store config commands
	envCommands: {}, // store env commands
	envEvents: {}, // store env events
	envGlobal: {}, // store env global
	reLoginBot: function () { }, // function relogin bot, will be set in bot/login/login.js
	Listening: null, // store current listening handle
	oldListening: [], // store old listening handle
	callbackListenTime: {}, // store callback listen 
	storage5Message: [], // store 5 message to check listening loop
	fcaApi: null, // store fca api
	botID: null // store bot id
};

global.db = {
	// all data
	allThreadData: [],
	allUserData: [],
	allDashBoardData: [],
	allGlobalData: [],

	// model
	threadModel: null,
	userModel: null,
	dashboardModel: null,
	globalModel: null,

	// handle data
	threadsData: null,
	usersData: null,
	dashBoardData: null,
	globalData: null,

	receivedTheFirstMessage: {}

	// all will be set in bot/login/loadData.js
};

global.client = {
	dirConfig,
	dirConfigCommands,
	dirAccount,
	countDown: {},
	cache: {},
	database: {
		creatingThreadData: [],
		creatingUserData: [],
		creatingDashBoardData: [],
		creatingGlobalData: []
	},
	commandBanned: configCommands.commandBanned
};

const utils = require("./utils.js");
global.utils = utils;
const { colors } = utils;

global.temp = {
	createThreadData: [],
	createUserData: [],
	createThreadDataError: [], // Can't get info of groups with instagram members
	filesOfGoogleDrive: {
		arraybuffer: {},
		stream: {},
		fileNames: {}
	},
	contentScripts: {
		cmds: {},
		events: {}
	}
};

// watch dirConfigCommands file and dirConfig
const watchAndReloadConfig = (dir, type, prop, logName) => {
	let lastModified = fs.statSync(dir).mtimeMs;
	let isFirstModified = true;

	fs.watch(dir, (eventType) => {
		if (eventType === type) {
			const oldConfig = global.GoatBot[prop];

			// wait 200ms to reload config
			setTimeout(() => {
				try {
					// if file change first time (when start bot, maybe you know it's called when start bot?) => not reload
					if (isFirstModified) {
						isFirstModified = false;
						return;
					}
					// if file not change => not reload
					if (lastModified === fs.statSync(dir).mtimeMs) {
						return;
					}
					global.GoatBot[prop] = JSON.parse(fs.readFileSync(dir, 'utf-8'));
					log.success(logName, `Reloaded ${dir.replace(process.cwd(), "")}`);
				}
				catch (err) {
					log.warn(logName, `Can't reload ${dir.replace(process.cwd(), "")}`);
					global.GoatBot[prop] = oldConfig;
				}
				finally {
					lastModified = fs.statSync(dir).mtimeMs;
				}
			}, 200);
		}
	});
};

watchAndReloadConfig(dirConfigCommands, 'change', 'configCommands', 'CONFIG COMMANDS');
watchAndReloadConfig(dirConfig, 'change', 'config', 'CONFIG');

global.GoatBot.envGlobal = global.GoatBot.configCommands.envGlobal;
global.GoatBot.envCommands = global.GoatBot.configCommands.envCommands;
global.GoatBot.envEvents = global.GoatBot.configCommands.envEvents;

// ———————————————— LOAD LANGUAGE ———————————————— //
const getText = global.utils.getText;

// ———————————————— AUTO RESTART ———————————————— //
if (config.autoRestart) {
	const time = config.autoRestart.time;
	if (!isNaN(time) && time > 0) {
		utils.log.info("AUTO RESTART", getText("Goat", "autoRestart1", utils.convertTime(time, true)));
		setTimeout(() => {
			utils.log.info("AUTO RESTART", "Restarting...");
			process.exit(2);
		}, time);
	}
	else if (typeof time == "string" && time.match(/^((((\d+,)+\d+|(\d+(\/|-|#)\d+)|\d+L?|\*(\/\d+)?|L(-\d+)?|\?|[A-Z]{3}(-[A-Z]{3})?) ?){5,7})$/gmi)) {
		utils.log.info("AUTO RESTART", getText("Goat", "autoRestart2", time));
		const cron = require("node-cron");
		cron.schedule(time, () => {
			utils.log.info("AUTO RESTART", "Restarting...");
			process.exit(2);
		});
	}
}


// ———————————————— E2EE PV BRIDGE (version Célestin) ———————————————— //
// Répond aux PV Messenger chiffrés de bout en bout via le pont Go "fbchat-bridge-e2ee".
// Prérequis : compiler le pont (dossier build/ ou variable FBCHAT_E2EE_BIN).
// ATTENTION : les noms de méthodes RPC (E2EE_METHODS) sont à vérifier dans
// bridge-e2ee/README.md et bridge-e2ee/main.go du dépôt fbchat-v2 avant le premier lancement.
(function startE2EEBridge() {
	const { spawn } = require("child_process");
	const E2EE_METHODS = {
		hello: "hello",
		start: "start",
		sendMessage: "sendE2EEMessage"
	};
	const E2EE_BIN = process.env.FBCHAT_E2EE_BIN || path.join(__dirname, "build", process.platform === "win32" ? "fbchat-bridge-e2ee.exe" : "fbchat-bridge-e2ee");

	// Désactivé par défaut. Pour l'activer : définir E2EE_ENABLE=1 avant de lancer le bot.
	if (process.env.E2EE_ENABLE !== "1")
		return;

	if (!fs.existsSync(E2EE_BIN)) {
		log.warn("E2EE", `Pont introuvable (${E2EE_BIN}) : réponses PV chiffrés désactivées`);
		return;
	}

	function loadCookie() {
		if (process.env.FB_COOKIE)
			return process.env.FB_COOKIE;
		const raw = fs.readFileSync(dirAccount, "utf8").trim();
		try {
			const arr = JSON.parse(raw);
			if (Array.isArray(arr))
				return arr.map(c => `${c.key || c.name}=${c.value}`).join("; ");
		}
		catch (e) { /* cookie brut */ }
		return raw;
	}

	let proc = null;
	let nextId = 1;
	let buffer = "";
	const pending = new Map();

	function call(method, params) {
		return new Promise((resolve, reject) => {
			if (!proc)
				return reject(new Error("pont non démarré"));
			const id = nextId++;
			pending.set(id, { resolve, reject });
			proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
			setTimeout(() => {
				if (pending.delete(id))
					reject(new Error("timeout " + method));
			}, 30000);
		});
	}

	// chatJid et senderJid viennent TOUJOURS de l'événement reçu (ne jamais les construire à la main)
	function sendE2EE(chatJid, text, replyTo) {
		const params = { chatJid, text };
		if (replyTo) {
			params.replyToId = replyTo.id;
			params.replyToSenderJid = replyTo.senderJid;
		}
		return call(E2EE_METHODS.sendMessage, params);
	}

	function findCommand(name) {
		const { commands, aliases } = global.GoatBot;
		return commands.get(name) || commands.get(aliases.get(name));
	}

	async function onE2EEMessage(data) {
		const { chatJid, senderJid, id, text } = data;
		if (!chatJid || !text)
			return;

		const reply = body => sendE2EE(chatJid, String(body), { id, senderJid });
		const prefix = global.GoatBot.config.prefix;
		// Groupe ou PV : champ du pont s'il existe, sinon JID de groupe en "@g.us"
		const isGroup = typeof data.isGroup === "boolean" ? data.isGroup : String(chatJid).endsWith("@g.us");

		if (text.startsWith(prefix)) {
			const args = text.slice(prefix.length).trim().split(/\s+/);
			const commandName = (args.shift() || "").toLowerCase();
			const command = findCommand(commandName);
			if (!command || !command.onStart)
				return reply("Commande inconnue : " + commandName);

			const event = {
				type: "message", body: text, threadID: chatJid, senderID: senderJid,
				messageID: id, isGroup, attachments: [], mentions: {}
			};
			const message = { reply: async body => reply(typeof body === "object" ? body.body || "" : body) };
			try {
				await command.onStart({ api: {}, event, args, message, commandName, role: 0, getLang: () => "" });
			}
			catch (err) {
				await reply("Erreur : " + err.message);
			}
			return;
		}

		// Message normal : réponse d'accueil en PV seulement (pas de spam dans les groupes)
		if (!isGroup)
			return reply("Salut ! Tape " + prefix + "help pour voir les commandes.");
	}

	function onLine(line) {
		let msg;
		try { msg = JSON.parse(line); }
		catch (e) { return; }

		// Réponse à un appel RPC
		if (msg.id != null && pending.has(msg.id)) {
			const { resolve, reject } = pending.get(msg.id);
			pending.delete(msg.id);
			return msg.error ? reject(new Error(msg.error.message || JSON.stringify(msg.error))) : resolve(msg.result);
		}
		// Événement : {method, params:{type,data}} ou directement {type,data}
		const evt = msg.params && msg.params.type ? msg.params : msg;
		if (evt && evt.type === "e2eeMessage")
			onE2EEMessage(evt.data || {}).catch(err => log.err("E2EE", err.message));
	}

	function start() {
		proc = spawn(E2EE_BIN, [], { stdio: ["pipe", "pipe", "pipe"] });
		proc.stdout.on("data", chunk => {
			buffer += chunk.toString("utf8");
			let i;
			while ((i = buffer.indexOf("\n")) >= 0) {
				const line = buffer.slice(0, i).trim();
				buffer = buffer.slice(i + 1);
				if (line)
					onLine(line);
			}
		});
		proc.stderr.on("data", d => log.info("E2EE", String(d).trim()));
		proc.on("exit", code => {
			log.warn("E2EE", `Pont arrêté (code ${code}), redémarrage dans 5 s`);
			proc = null;
			for (const { reject } of pending.values())
				reject(new Error("pont arrêté"));
			pending.clear();
			setTimeout(start, 5000);
		});

		(async () => {
			await call(E2EE_METHODS.hello, {}).catch(() => { /* handshake facultatif */ });
			await call(E2EE_METHODS.start, {
				cookies: loadCookie(),
				enableE2EE: true,
				e2eeMemoryOnly: false,
				devicePath: path.join(__dirname, "e2ee-device.json")
			});
			log.success("E2EE", "Pont prêt");
		})().catch(err => log.err("E2EE", "Init échouée : " + err.message));
	}

	start();
})();


	// ———————————————— CHECK VERSION ———————————————— //
	axios.get("https://raw.githubusercontent.com/ntkhang03/Goat-Bot-V2/main/package.json")
		.then(({ data: { version } }) => {
			const currentVersion = require("./package.json").version;
			if (compareVersion(version, currentVersion) === 1)
				utils.log.master("NEW VERSION", getText(
					"Goat",
					"newVersionDetected",
					colors.gray(currentVersion),
					colors.hex("#eb6a07", version),
					colors.hex("#eb6a07", "node update")
				));
			// ———————————————————— LOGIN ———————————————————— //
			require(`./bot/login/login${NODE_ENV === 'development' ? '.dev.js' : '.js'}`);
		})
		.catch((err) => {
			utils.log.warn("VERSION CHECK", "Failed to fetch latest version info.");
			require(`./bot/login/login${NODE_ENV === 'development' ? '.dev.js' : '.js'}`);
		});

function compareVersion(version1, version2) {
	const v1 = version1.split(".");
	const v2 = version2.split(".");
	for (let i = 0; i < 3; i++) {
		if (parseInt(v1[i]) > parseInt(v2[i]))
			return 1; // version1 > version2
		if (parseInt(v1[i]) < parseInt(v2[i]))
			return -1; // version1 < version2
	}
	return 0; // version1 = version2
							}
		
