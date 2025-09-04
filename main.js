const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const https = require('https');
const http = require('http');
const EventEmitter = require('events');

const author = "t.me/Bengamin_Button t.me/XillenAdapter";

class XillenVoiceAssistant extends EventEmitter {
    constructor() {
        super();
        this.isListening = false;
        this.isProcessing = false;
        this.commands = new Map();
        this.skills = new Map();
        this.memory = new Map();
        this.config = {
            language: 'ru',
            voice: 'female',
            speed: 1.0,
            volume: 0.8,
            hotword: 'xillen',
            timeout: 5000,
            apiKey: '',
            device: 'default'
        };
        this.statistics = {
            commandsExecuted: 0,
            totalListeningTime: 0,
            errors: 0,
            startTime: Date.now()
        };
        this.setupDefaultCommands();
        this.setupDefaultSkills();
    }

    setupDefaultCommands() {
        this.addCommand('время', () => {
            const now = new Date();
            const time = now.toLocaleTimeString('ru-RU');
            this.speak(`Текущее время: ${time}`);
        });

        this.addCommand('дата', () => {
            const now = new Date();
            const date = now.toLocaleDateString('ru-RU');
            this.speak(`Сегодня: ${date}`);
        });

        this.addCommand('погода', () => {
            this.getWeather().then(weather => {
                this.speak(weather);
            }).catch(() => {
                this.speak('Не удалось получить информацию о погоде');
            });
        });

        this.addCommand('новости', () => {
            this.getNews().then(news => {
                this.speak(news);
            }).catch(() => {
                this.speak('Не удалось получить новости');
            });
        });

        this.addCommand('музыка', () => {
            this.playMusic();
        });

        this.addCommand('стоп', () => {
            this.stopListening();
        });

        this.addCommand('помощь', () => {
            this.showHelp();
        });

        this.addCommand('статистика', () => {
            this.showStatistics();
        });
    }

    setupDefaultSkills() {
        this.addSkill('calculator', {
            name: 'Калькулятор',
            description: 'Выполняет математические вычисления',
            execute: (text) => {
                try {
                    const result = eval(text.replace(/[^0-9+\-*/().]/g, ''));
                    this.speak(`Результат: ${result}`);
                } catch (error) {
                    this.speak('Ошибка в вычислении');
                }
            }
        });

        this.addSkill('translator', {
            name: 'Переводчик',
            description: 'Переводит текст на разные языки',
            execute: (text) => {
                const translated = this.translateText(text);
                this.speak(`Перевод: ${translated}`);
            }
        });

        this.addSkill('reminder', {
            name: 'Напоминания',
            description: 'Устанавливает напоминания',
            execute: (text) => {
                this.setReminder(text);
            }
        });

        this.addSkill('joke', {
            name: 'Шутки',
            description: 'Рассказывает случайные шутки',
            execute: () => {
                const joke = this.getRandomJoke();
                this.speak(joke);
            }
        });
    }

    addCommand(trigger, handler) {
        this.commands.set(trigger.toLowerCase(), handler);
    }

    addSkill(name, skill) {
        this.skills.set(name, skill);
    }

    startListening() {
        if (this.isListening) {
            this.speak('Я уже слушаю');
            return;
        }

        this.isListening = true;
        this.speak('Слушаю вас');
        this.emit('listeningStarted');

        this.startVoiceRecognition();
    }

    stopListening() {
        if (!this.isListening) {
            return;
        }

        this.isListening = false;
        this.speak('Перестаю слушать');
        this.emit('listeningStopped');
    }

    startVoiceRecognition() {
        const recognition = new (window.SpeechRecognition || window.webkitSpeechRecognition)();
        recognition.lang = this.config.language;
        recognition.continuous = true;
        recognition.interimResults = true;

        recognition.onstart = () => {
            console.log('Голосовое распознавание запущено');
        };

        recognition.onresult = (event) => {
            let finalTranscript = '';
            let interimTranscript = '';

            for (let i = event.resultIndex; i < event.results.length; i++) {
                const transcript = event.results[i][0].transcript;
                if (event.results[i].isFinal) {
                    finalTranscript += transcript;
                } else {
                    interimTranscript += transcript;
                }
            }

            if (finalTranscript) {
                this.processCommand(finalTranscript.trim());
            }
        };

        recognition.onerror = (event) => {
            console.error('Ошибка распознавания:', event.error);
            this.statistics.errors++;
            this.emit('error', event.error);
        };

        recognition.onend = () => {
            if (this.isListening) {
                setTimeout(() => {
                    recognition.start();
                }, 100);
            }
        };

        recognition.start();
    }

    processCommand(text) {
        if (this.isProcessing) {
            return;
        }

        this.isProcessing = true;
        this.statistics.commandsExecuted++;

        const lowerText = text.toLowerCase();
        let commandFound = false;

        for (const [trigger, handler] of this.commands) {
            if (lowerText.includes(trigger)) {
                commandFound = true;
                this.emit('commandExecuted', { trigger, text });
                handler();
                break;
            }
        }

        if (!commandFound) {
            this.processWithSkills(text);
        }

        this.isProcessing = false;
    }

    processWithSkills(text) {
        for (const [name, skill] of this.skills) {
            if (skill.canHandle && skill.canHandle(text)) {
                skill.execute(text);
                return;
            }
        }

        this.speak('Я не понял команду. Скажите "помощь" для списка команд');
    }

    speak(text) {
        if (!('speechSynthesis' in window)) {
            console.log('Голосовой синтез не поддерживается');
            return;
        }

        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = this.config.language;
        utterance.rate = this.config.speed;
        utterance.volume = this.config.volume;

        const voices = speechSynthesis.getVoices();
        const voice = voices.find(v => v.lang.startsWith(this.config.language));
        if (voice) {
            utterance.voice = voice;
        }

        utterance.onstart = () => {
            this.emit('speakingStarted', text);
        };

        utterance.onend = () => {
            this.emit('speakingEnded', text);
        };

        speechSynthesis.speak(utterance);
    }

    async getWeather() {
        return new Promise((resolve, reject) => {
            const url = 'https://api.openweathermap.org/data/2.5/weather?q=Moscow&appid=' + this.config.apiKey + '&units=metric&lang=ru';
            
            https.get(url, (res) => {
                let data = '';
                res.on('data', (chunk) => data += chunk);
                res.on('end', () => {
                    try {
                        const weather = JSON.parse(data);
                        const description = weather.weather[0].description;
                        const temp = Math.round(weather.main.temp);
                        resolve(`Погода в Москве: ${description}, температура ${temp} градусов`);
                    } catch (error) {
                        reject(error);
                    }
                });
            }).on('error', reject);
        });
    }

    async getNews() {
        return new Promise((resolve, reject) => {
            const url = 'https://newsapi.org/v2/top-headlines?country=ru&apiKey=' + this.config.apiKey;
            
            https.get(url, (res) => {
                let data = '';
                res.on('data', (chunk) => data += chunk);
                res.on('end', () => {
                    try {
                        const news = JSON.parse(data);
                        if (news.articles && news.articles.length > 0) {
                            const headline = news.articles[0].title;
                            resolve(`Главная новость: ${headline}`);
                        } else {
                            resolve('Новости не найдены');
                        }
                    } catch (error) {
                        reject(error);
                    }
                });
            }).on('error', reject);
        });
    }

    playMusic() {
        this.speak('Включаю музыку');
        const audio = new Audio();
        audio.src = 'data:audio/wav;base64,UklGRnoGAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQoGAACBhYqFbF1fdJivrJBhNjVgodDbq2EcBj+a2/LDciUFLIHO8tiJNwgZaLvt559NEAxQp+PwtmMcBjiR1/LMeSwFJHfH8N2QQAoUXrTp66hVFApGn+DyvmwhBSuBzvLZiTYIG2m98OScTgwOUarm7blmGgU7k9n1unEiBC13yO/eizEIHWq+8+OWT';
        audio.play().catch(() => {
            this.speak('Не удалось воспроизвести музыку');
        });
    }

    translateText(text) {
        const translations = {
            'hello': 'привет',
            'world': 'мир',
            'goodbye': 'до свидания',
            'thank you': 'спасибо',
            'yes': 'да',
            'no': 'нет'
        };
        
        return translations[text.toLowerCase()] || text;
    }

    setReminder(text) {
        const timeMatch = text.match(/(\d+)\s*(минут|час|часа|часов)/);
        if (timeMatch) {
            const time = parseInt(timeMatch[1]);
            const unit = timeMatch[2];
            let delay = time * 60 * 1000;
            
            if (unit.includes('час')) {
                delay = time * 60 * 60 * 1000;
            }
            
            setTimeout(() => {
                this.speak('Напоминание: ' + text);
            }, delay);
            
            this.speak(`Напоминание установлено на ${time} ${unit}`);
        } else {
            this.speak('Не удалось распознать время для напоминания');
        }
    }

    getRandomJoke() {
        const jokes = [
            'Почему программисты не любят природу? Потому что в ней слишком много багов!',
            'Что общего у программиста и волшебника? Оба работают с магией!',
            'Почему JavaScript разработчик не может найти работу? Потому что он ищет в HTML!',
            'Как называется программист, который не пьет кофе? Не программист!',
            'Почему Python программисты любят змей? Потому что они ползают по коду!'
        ];
        return jokes[Math.floor(Math.random() * jokes.length)];
    }

    showHelp() {
        const helpText = `
Доступные команды:
- время - показать текущее время
- дата - показать текущую дату
- погода - узнать погоду
- новости - получить новости
- музыка - включить музыку
- стоп - остановить прослушивание
- помощь - показать эту справку
- статистика - показать статистику

Навыки:
- Калькулятор - выполняет вычисления
- Переводчик - переводит текст
- Напоминания - устанавливает напоминания
- Шутки - рассказывает шутки
        `;
        this.speak(helpText);
    }

    showStatistics() {
        const uptime = Date.now() - this.statistics.startTime;
        const hours = Math.floor(uptime / (1000 * 60 * 60));
        const minutes = Math.floor((uptime % (1000 * 60 * 60)) / (1000 * 60));
        
        const stats = `
Статистика:
- Команд выполнено: ${this.statistics.commandsExecuted}
- Время работы: ${hours} часов ${minutes} минут
- Ошибок: ${this.statistics.errors}
- Навыков: ${this.skills.size}
- Команд: ${this.commands.size}
        `;
        this.speak(stats);
    }

    saveMemory() {
        const data = {
            memory: Array.from(this.memory.entries()),
            config: this.config,
            statistics: this.statistics
        };
        fs.writeFileSync('voice_assistant_memory.json', JSON.stringify(data, null, 2));
    }

    loadMemory() {
        try {
            const data = JSON.parse(fs.readFileSync('voice_assistant_memory.json', 'utf8'));
            this.memory = new Map(data.memory);
            this.config = { ...this.config, ...data.config };
            this.statistics = { ...this.statistics, ...data.statistics };
        } catch (error) {
            console.log('Файл памяти не найден, начинаю с чистого листа');
        }
    }

    start() {
        this.loadMemory();
        console.log(`${author}`);
        console.log('🎤 Xillen Voice Assistant запущен!');
        console.log('Скажите "xillen" для активации');
        
        this.emit('started');
        
        setInterval(() => {
            this.saveMemory();
        }, 60000);
    }

    stop() {
        this.saveMemory();
        this.stopListening();
        console.log('🛑 Voice Assistant остановлен');
        this.emit('stopped');
    }
}

if (typeof window !== 'undefined') {
    window.XillenVoiceAssistant = XillenVoiceAssistant;
} else {
    module.exports = XillenVoiceAssistant;
}