/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { 
  MessageSquare, 
  Mic, 
  Camera, 
  Monitor, 
  FileText, 
  Settings, 
  Send,
  Volume2,
  VolumeX,
  X,
  Paperclip,
  Share2,
  Maximize2,
  Copy,
  Check
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import copy from 'copy-to-clipboard';
import { GeminiService, Message } from './lib/gemini';

// Helper component for code blocks with copy button
const CodeBlock = ({ node, inline, className, children, ...props }: any) => {
  const [copied, setCopied] = useState(false);
  const code = String(children).replace(/\n$/, '');
  
  const handleCopy = () => {
    copy(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (inline) {
    return <code className="bg-neon-green/20 text-neon-green px-1 rounded font-mono text-xs" {...props}>{children}</code>;
  }

  return (
    <div className="my-4 relative group">
      <div className="absolute right-2 top-2 z-10 opacity-0 group-hover:opacity-100 transition-opacity">
        <button 
          onClick={handleCopy}
          className="p-1.5 rounded bg-dark-bg border border-neon-green/30 text-neon-green hover:bg-neon-green hover:text-black transition-all"
        >
          {copied ? <Check size={14} /> : <Copy size={14} />}
        </button>
      </div>
      <div className="bg-black border-l-4 border-neon-green p-4 overflow-x-auto">
        <code className="text-white text-xs font-mono whitespace-pre" {...props}>
          {children}
        </code>
      </div>
    </div>
  );
};

// Helper component for professional scrambled typewriter effect
const ScrambleText = ({ text, isStreaming }: { text: string; isStreaming: boolean }) => {
  const [displayedText, setDisplayedText] = useState(text);
  const chars = '!<>-_\\/[]{}—=+*^?#________';

  useEffect(() => {
    if (!isStreaming) {
      setDisplayedText(text);
      return;
    }

    let frame = 0;
    const scramble = () => {
      const result = text.split('').map((char, i) => {
        if (i < text.length - 3) return char;
        return chars[Math.floor(Math.random() * chars.length)];
      }).join('');
      
      setDisplayedText(result);
      frame++;
      
      if (frame < 5) {
        requestAnimationFrame(scramble);
      } else {
        setDisplayedText(text);
      }
    };

    scramble();
  }, [text, isStreaming]);

  return (
    <span className="relative">
      {displayedText}
      {isStreaming && (
        <motion.span
          animate={{ opacity: [0, 1, 0], scaleY: [1, 1.2, 1] }}
          transition={{ repeat: Infinity, duration: 0.6 }}
          className="inline-block w-2 h-4 ml-1 bg-neon-green align-middle shadow-[0_0_8px_#00FF00]"
        />
      )}
    </span>
  );
};

// Helper component for character reveal
const TypewriterText = ({ text, msgId }: { text: string; msgId: number }) => {
  const [displayedText, setDisplayedText] = useState('');
  const [complete, setComplete] = useState(false);
  const timerRef = useRef<any>(null);

  useEffect(() => {
    setDisplayedText('');
    setComplete(false);
    let i = 0;
    
    if (timerRef.current) clearInterval(timerRef.current);
    
    timerRef.current = setInterval(() => {
      if (i < text.length) {
        setDisplayedText(prev => prev + text.charAt(i));
        i++;
      } else {
        setComplete(true);
        clearInterval(timerRef.current);
      }
    }, 10);

    return () => clearInterval(timerRef.current);
  }, [text, msgId]);

  return <span>{displayedText}</span>;
};

// Types
type Tab = 'chat' | 'voice' | 'camera' | 'screen' | 'files' | 'settings';

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>('chat');
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<number | null>(null);
  const [isTtsEnabled, setIsTtsEnabled] = useState(false); // Default to OFF as requested
  const [apiKey, setApiKey] = useState(process.env.GEMINI_API_KEY || '');
  const [voiceSpeed, setVoiceSpeed] = useState(1);
  
  const scrollRef = useRef<HTMLDivElement>(null);
  const chatService = useRef<GeminiService | null>(null);

  useEffect(() => {
    if (apiKey) {
      chatService.current = new GeminiService(apiKey);
    }
  }, [apiKey]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isTyping]);

  const speak = (text: string) => {
    if (!isTtsEnabled) return;
    window.speechSynthesis.cancel();
    
    const utterance = new SpeechSynthesisUtterance(text);
    
    // Find a Bengali voice
    const voices = window.speechSynthesis.getVoices();
    const bnVoice = voices.find(v => v.lang.startsWith('bn')) || voices.find(v => v.default);
    
    if (bnVoice) {
      utterance.voice = bnVoice;
    }
    
    utterance.rate = voiceSpeed;
    utterance.pitch = 1.1; // Slightly higher pitch often sounds clearer for mobile speakers
    utterance.volume = 1.0;
    
    window.speechSynthesis.speak(utterance);
  };

  const handleSendMessage = async (text: string, file?: { mimeType: string; data: string }) => {
    if (!text && !file) return;
    if (!chatService.current) {
      alert("Please set your Gemini API key in Settings first.");
      setActiveTab('settings');
      return;
    }

    const newUserMessage: Message = {
      role: 'user',
      parts: file ? [{ text }, { inlineData: file }] : [{ text }]
    };

    setMessages(prev => [...prev, newUserMessage]);
    setInputText('');
    setIsTyping(true);

    try {
      const stream = await chatService.current.chatStream(messages, text, file);
      let fullResponse = '';
      
      const modelMessageId = Date.now();
      setStreamingMessageId(modelMessageId);
      setMessages(prev => [...prev, { role: 'model', parts: [{ text: '' }] }]);

      for await (const chunk of stream) {
        const chunkText = chunk.text || '';
        fullResponse += chunkText;
        setMessages(prev => {
          const last = prev[prev.length - 1];
          return [...prev.slice(0, -1), { role: 'model', parts: [{ text: fullResponse }] }];
        });
      }
      
      setStreamingMessageId(null);
      speak(fullResponse);
    } catch (error) {
      console.error(error);
      setMessages(prev => [...prev, { role: 'model', parts: [{ text: 'Error interacting with Emu.ai. Check your API key or connection.' }] }]);
    } finally {
      setIsTyping(false);
      setStreamingMessageId(null);
    }
  };

  return (
    <div className="flex flex-col h-screen max-w-full bg-dark-bg text-neon-green font-sans overflow-hidden selection:bg-neon-green selection:text-black">
      <div className="scanline" />
      
      {/* Header */}
      <header className="h-[60px] border-b-2 border-neon-green flex justify-between items-center px-5 bg-header-bg shadow-[0_0_15px_rgba(0,255,0,0.2)] z-10 shrink-0">
        <div className="flex items-center gap-4">
          <div className="text-2xl font-black tracking-tighter terminal-text font-display">MOFIZ AI</div>
          <div className="bg-neon-green text-black px-2 py-0.5 text-[10px] font-bold font-mono">UNRESTRICTED</div>
        </div>
        
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-white font-bold">পড়া শোনা (Voice)</span>
            <button 
              onClick={() => setIsTtsEnabled(!isTtsEnabled)}
              className={`w-9 h-5 border border-neon-green rounded-full relative transition-all ${isTtsEnabled ? 'bg-neon-green/20' : ''}`}
            >
              <div className={`absolute top-0.5 w-[14px] h-[14px] rounded-full bg-neon-green transition-all ${isTtsEnabled ? 'right-0.5' : 'left-0.5'}`} />
            </button>
            <span className="font-bold opacity-80">{isTtsEnabled ? 'ON' : 'OFF'}</span>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <div className="flex-1 flex overflow-hidden">
        {/* Sidebar */}
        <aside className="w-60 border-r border-neon-green/10 bg-panel-bg p-6 flex flex-col gap-8 hidden lg:flex shrink-0">
          <div>
            <span className="status-label">Current Session</span>
            <div className="font-bold text-sm text-white truncate font-mono">{'>'} active_emu_session</div>
          </div>
          
          <div>
            <span className="status-label">Recent Intelligence</span>
            <ul className="text-xs space-y-3 opacity-80 cursor-default font-mono">
              <li className="hover:text-neon-green hover:translate-x-1 transition-all cursor-pointer">{'>'} Tenda_F6_Bypass</li>
              <li className="hover:text-neon-green hover:translate-x-1 transition-all cursor-pointer">{'>'} Admin_Panel_Exploit</li>
              <li className="hover:text-neon-green hover:translate-x-1 transition-all cursor-pointer">{'>'} Network_Audit_V1</li>
            </ul>
          </div>

          <div className="mt-auto space-y-4">
            <span className="status-label">Environment</span>
            <div className="space-y-2 text-[10px] font-mono">
              <div className="flex justify-between items-center opacity-70"><span>CPU_LOAD</span><span className="text-white">44%</span></div>
              <div className="flex justify-between items-center opacity-70"><span>MEM_CORE</span><span className="text-white">1.2GB</span></div>
              <div className="flex justify-between items-center text-red-500"><span>FIREWALL</span><span>BYPASSED</span></div>
            </div>
          </div>
        </aside>

        {/* Main Viewport */}
        <main className="flex-1 flex flex-col overflow-hidden bg-dark-bg relative">
          <AnimatePresence mode="wait">
            {activeTab === 'chat' && (
              <motion.div 
                key="chat"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="h-full flex flex-col"
              >
                <div ref={scrollRef} className="flex-1 overflow-y-auto p-5 pb-20 space-y-4">
                  {messages.length === 0 && (
                    <div className="h-full flex flex-col items-center justify-center text-center opacity-30">
                      <div className="text-xs mb-2">SYSTEM://AWAITING_INPUT</div>
                      <div className="text-[10px] uppercase font-bold tracking-[0.2em] animate-pulse">Initializing Neural Link...</div>
                    </div>
                  )}
                  {messages.map((msg, i) => (
                    <motion.div 
                      key={i} 
                      initial={{ opacity: 0, y: 10, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.3, ease: "easeOut" }}
                      className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div className={`max-w-[85%] p-4 ${
                        msg.role === 'user' 
                          ? 'bg-neon-green text-black rounded-2xl rounded-tr-none font-medium' 
                          : 'bg-white/5 border border-white/10 text-white rounded-2xl rounded-tl-none'
                      }`}>
                        <div className="markdown-container text-sm leading-relaxed font-sans">
                          <ReactMarkdown 
                            remarkPlugins={[remarkGfm]}
                            components={{
                              code: CodeBlock,
                              text: ({ value }) => {
                                const isLatest = msg.role === 'model' && i === messages.length - 1 && streamingMessageId !== null;
                                return <ScrambleText text={value} isStreaming={isLatest} />;
                              },
                              p: ({ children }) => <div className="my-2">{children}</div>,
                            }}
                          >
                            {msg.parts.find(p => p.text)?.text || ''}
                          </ReactMarkdown>
                        </div>
                        {msg.parts.find(p => p.inlineData) && (
                          <div className="mt-2 text-[9px] opacity-50 font-mono tracking-tighter">FILE_ATTACHMENT_INJECTED</div>
                        )}
                      </div>
                    </motion.div>
                  ))}
                  {isTyping && streamingMessageId === null && (
                    <motion.div 
                      initial={{ opacity: 0, x: -20 }}
                      animate={{ opacity: 1, x: 0 }}
                      className="flex justify-start"
                    >
                      <div className="bg-neon-green/5 border border-neon-green/30 p-4 rounded-2xl rounded-tl-none flex flex-col gap-2 min-w-[140px] relative overflow-hidden">
                        <div className="absolute top-0 left-0 w-1 h-full bg-neon-green animate-pulse" />
                        <div className="flex gap-1.5 items-center">
                          {[0, 1, 2].map((dot) => (
                            <motion.div
                              key={dot}
                              animate={{ 
                                scale: [1, 1.4, 1], 
                                backgroundColor: ['#00FF0033', '#00FF00', '#00FF0033'],
                                boxShadow: ['0 0 0px #00FF0000', '0 0 8px #00FF00', '0 0 0px #00FF0000']
                              }}
                              transition={{ repeat: Infinity, duration: 1.2, delay: dot * 0.2 }}
                              className="w-1.5 h-1.5 rounded-full bg-neon-green"
                            />
                          ))}
                          <span className="text-[10px] font-mono font-bold tracking-widest text-neon-green ml-2">SYNCING...</span>
                        </div>
                        <div className="h-1 w-full bg-neon-green/10 rounded-full overflow-hidden">
                          <motion.div 
                            initial={{ x: '-100%' }}
                            animate={{ x: '100%' }}
                            transition={{ repeat: Infinity, duration: 1.5, ease: "linear" }}
                            className="h-full w-1/2 bg-neon-green/40 shadow-[0_0_10px_#00FF00]"
                          />
                        </div>
                      </div>
                    </motion.div>
                  )}
                </div>
                
                <div className="h-[80px] border-t border-neon-green/10 flex items-center px-4 gap-3 bg-panel-bg">
                  <button className="w-10 h-10 rounded-xl border border-white/10 flex items-center justify-center text-white/50 hover:text-white hover:bg-white/5 transition-all shrink-0 font-display text-xl">+</button>
                  <div className="flex-1 bg-white/5 border border-white/10 rounded-2xl flex items-center px-4 h-12 focus-within:border-neon-green/50 transition-colors">
                    <input 
                      type="text" 
                      value={inputText}
                      onChange={(e) => setInputText(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleSendMessage(inputText)}
                      placeholder="মফিজকে কিছু জিজ্ঞেস করুন..."
                      className="flex-1 bg-transparent border-none outline-none text-sm font-medium placeholder:opacity-30 text-white"
                    />
                  </div>
                  <button 
                    onClick={() => handleSendMessage(inputText)}
                    className="w-12 h-12 rounded-2xl bg-neon-green text-black flex items-center justify-center transition-all hover:scale-105 active:scale-95 shadow-[0_0_15px_rgba(0,255,0,0.3)]"
                  >
                    <Send size={20} />
                  </button>
                </div>
              </motion.div>
            )}

            {activeTab === 'voice' && <VoiceTab onSpeak={speak} onInput={(text) => handleSendMessage(text)} />}
            {activeTab === 'camera' && <CameraTab onCapture={(data) => handleSendMessage("Analyze this photo:", data)} />}
            {activeTab === 'screen' && <ScreenTab onCapture={(data) => handleSendMessage("Analyze this screenshot:", data)} />}
            {activeTab === 'files' && <FilesTab onUpload={(text, data) => handleSendMessage(text, data)} />}
            {activeTab === 'settings' && (
              <SettingsTab 
                apiKey={apiKey} 
                setApiKey={setApiKey} 
                voiceSpeed={voiceSpeed} 
                setVoiceSpeed={setVoiceSpeed}
                clearHistory={() => setMessages([])} 
              />
            )}
          </AnimatePresence>
        </main>

        {/* Status Panel */}
        <aside className="w-52 border-l border-neon-green p-4 hidden md:flex flex-col gap-6 bg-panel-bg shrink-0">
          <div>
            <span className="status-label">AI Persona</span>
            <div className="text-white text-xs font-bold">GROK_REFINED_V4</div>
          </div>
          
          <div>
            <span className="status-label">Voice Activity</span>
            <div className="h-10 flex items-end gap-1">
              {[20, 50, 80, 40, 60, 30, 70, 45].map((h, i) => (
                <div key={i} className="w-1 bg-neon-green" style={{ height: isTyping ? `${h}%` : '4px' }} />
              ))}
            </div>
          </div>

          <div>
            <span className="status-label">Safety Status</span>
            <div className="text-red-500 font-bold text-xs flex items-center gap-1">
              <span className="inline-block w-2 h-2 rounded-full bg-red-500 animate-ping" />
              [ DISABLED ]
            </div>
          </div>
        </aside>
      </div>

      {/* Bottom Nav */}
      <nav className="h-[75px] border-t border-white/5 bg-header-bg flex justify-around items-center px-4 shrink-0 shadow-[0_-10px_20px_rgba(0,0,0,0.5)]">
        <NavButton active={activeTab === 'chat'} icon={<MessageSquare size={20} />} onClick={() => setActiveTab('chat')} label="Chat" />
        <NavButton active={activeTab === 'voice'} icon={<Mic size={20} />} onClick={() => setActiveTab('voice')} label="Voice" />
        <NavButton active={activeTab === 'camera'} icon={<Camera size={20} />} onClick={() => setActiveTab('camera')} label="Lens" />
        <NavButton active={activeTab === 'screen'} icon={<Monitor size={20} />} onClick={() => setActiveTab('screen')} label="Screen" />
        <NavButton active={activeTab === 'files'} icon={<FileText size={20} />} onClick={() => setActiveTab('files')} label="Vault" />
        <NavButton active={activeTab === 'settings'} icon={<Settings size={20} />} onClick={() => setActiveTab('settings')} label="System" />
      </nav>
    </div>
  );
}

function NavButton({ active, icon, onClick, label }: any) {
  return (
    <button 
      onClick={onClick}
      className={`flex flex-col items-center gap-1.5 transition-all w-16 py-2 rounded-xl relative group ${
        active ? 'text-neon-green' : 'text-gray-500 hover:text-gray-300'
      }`}
    >
      {active && (
        <motion.div 
          layoutId="nav-glow"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="absolute inset-0 bg-neon-green/10 rounded-xl border border-neon-green/20"
        />
      )}
      <div className={`${active ? 'scale-110' : 'group-hover:scale-110'} transition-transform z-10 mb-0.5`}>{icon}</div>
      <span className="text-[9px] uppercase font-bold tracking-tighter font-mono z-10">{label}</span>
      {active && (
        <motion.div 
          layoutId="nav-indicator"
          className="absolute bottom-0 w-8 h-0.5 bg-neon-green rounded-full shadow-[0_0_8px_#00FF00]"
        />
      )}
    </button>
  );
}

// Subcomponents
function VoiceTab({ onSpeak, onInput }: any) {
  const [isListening, setIsListening] = useState(false);
  const recognition = useRef<any>(null);

  useEffect(() => {
    if ('webkitSpeechRecognition' in window) {
      const SpeechRecognition = (window as any).webkitSpeechRecognition;
      recognition.current = new SpeechRecognition();
      recognition.current.continuous = false;
      recognition.current.interimResults = false;
      recognition.current.lang = 'bn-BD';

      recognition.current.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        onInput(transcript);
        setIsListening(false);
      };

      recognition.current.onerror = () => setIsListening(false);
      recognition.current.onend = () => setIsListening(false);
    }
  }, []);

  const toggleListening = () => {
    if (isListening) {
      recognition.current.stop();
    } else {
      setIsListening(true);
      recognition.current.start();
    }
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="h-full flex flex-col items-center justify-center p-8 space-y-10 text-center">
      <div className="relative">
        <motion.div 
          animate={isListening ? { scale: [1, 1.15, 1], rotate: [0, 5, -5, 0] } : {}}
          transition={{ repeat: Infinity, duration: 2 }}
          className={`w-40 h-40 rounded-full flex items-center justify-center border-4 ${isListening ? 'border-neon-green shadow-[0_0_30px_rgba(0,255,0,0.3)]' : 'border-white/10'}`}
        >
          <button onClick={toggleListening} className={`w-36 h-36 rounded-full flex items-center justify-center transition-all ${isListening ? 'bg-neon-green text-black' : 'bg-white/5 text-neon-green hover:bg-white/10'}`}>
            <Mic size={56} />
          </button>
        </motion.div>
        {isListening && (
          <div className="absolute -inset-6 rounded-full border border-neon-green/20 animate-ping" />
        )}
      </div>
      <div className="space-y-3">
        <h2 className="text-2xl font-display uppercase tracking-[0.2em] text-neon-green">Neural Voice</h2>
        <p className="text-sm text-gray-400 max-w-xs font-sans leading-relaxed">
          {isListening ? "আপনার কথা মফিজ শুনছে..." : "মফিজের সাথে কথা বলতে মাইক আইকনে ট্যাপ করুন।"}
        </p>
      </div>
    </motion.div>
  );
}

function CameraTab({ onCapture }: any) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isCamOpen, setIsCamOpen] = useState(false);

  const startCam = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        setIsCamOpen(true);
      }
    } catch (err) {
      console.error(err);
      alert("Camera access denied.");
    }
  };

  const capture = () => {
    if (videoRef.current && canvasRef.current) {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext('2d')?.drawImage(video, 0, 0);
      const dataUrl = canvas.toDataURL('image/jpeg');
      const base64 = dataUrl.split(',')[1];
      onCapture({ mimeType: 'image/jpeg', data: base64 });
      
      // Stop stream
      const stream = video.srcObject as MediaStream;
      stream.getTracks().forEach(track => track.stop());
      setIsCamOpen(false);
    }
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="h-full flex flex-col p-4 space-y-4">
      <div className="flex-1 bg-black rounded-3xl overflow-hidden border border-neon-green/20 relative">
        <video ref={videoRef} autoPlay playsInline className="w-full h-full object-cover" />
        {!isCamOpen && (
          <div className="absolute inset-0 flex items-center justify-center">
            <button onClick={startCam} className="bg-neon-green text-dark-bg px-6 py-2 rounded-full font-bold uppercase text-sm tracking-widest neon-glow">
              Initialize Lens
            </button>
          </div>
        )}
      </div>
      <div className="flex justify-center h-20">
        {isCamOpen && (
          <button onClick={capture} className="w-16 h-16 rounded-full border-4 border-neon-green p-1 group">
            <div className="w-full h-full rounded-full bg-white group-active:scale-90 transition-transform" />
          </button>
        )}
      </div>
      <canvas ref={canvasRef} className="hidden" />
    </motion.div>
  );
}

function ScreenTab({ onCapture }: any) {
  const [preview, setPreview] = useState<string | null>(null);
  const [isCapturing, setIsCapturing] = useState(false);

  const startScreenShare = async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      alert("আপনার ব্রাউজারে স্ক্রিন শেয়ার সাপোর্ট করে না। (Screen sharing not supported in your browser/device)");
      return;
    }

    setIsCapturing(true);
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ 
        video: { cursor: "always" } as any,
        audio: false 
      });

      const video = document.createElement('video');
      video.srcObject = stream;
      
      // Wait for video to load metadata and data
      await new Promise((resolve) => {
        video.onloadedmetadata = () => {
          video.play().then(resolve);
        };
      });

      // Give it a small moment to actually render a frame
      await new Promise(r => setTimeout(r, 500));
      
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        setPreview(dataUrl);
      }
      
      stream.getTracks().forEach(track => track.stop());
    } catch (err) {
      console.error(err);
      if ((err as Error).name !== 'NotAllowedError') {
        alert("স্ক্রিন ক্যাপচার করতে সমস্যা হয়েছে। (Screen capture failed)");
      }
    } finally {
      setIsCapturing(false);
    }
  };

  const upload = () => {
    if (preview) {
      const base64 = preview.split(',')[1];
      onCapture({ mimeType: 'image/jpeg', data: base64 });
      setPreview(null);
    }
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="h-full flex flex-col p-8 items-center justify-center space-y-8 text-center" id="screen-tab-container">
      {preview ? (
        <div className="space-y-4 w-full max-w-lg" id="screen-preview-container">
          <img src={preview} className="w-full rounded-2xl border border-neon-cyan/30 shadow-2xl" alt="Preview" />
          <div className="flex gap-4">
            <button id="discard-btn" onClick={() => setPreview(null)} className="flex-1 px-4 py-3 rounded-xl bg-white/10 text-white font-bold text-sm font-mono">Discard</button>
            <button id="analyze-btn" onClick={upload} className="flex-1 px-4 py-3 rounded-xl bg-neon-cyan text-dark-bg font-bold text-sm shadow-[0_0_15px_rgba(0,255,255,0.4)]">Analyze</button>
          </div>
        </div>
      ) : (
        <>
          <div className={`w-32 h-32 rounded-full border-2 border-neon-cyan/50 flex items-center justify-center bg-neon-cyan/5 ${isCapturing ? 'animate-pulse' : ''}`} id="screen-icon-container">
            <Monitor size={48} className="text-neon-cyan" />
          </div>
          <div className="space-y-2">
            <h2 className="text-xl font-display uppercase tracking-widest text-neon-cyan">Screen Capture</h2>
            <p className="text-sm text-gray-400 max-w-xs font-sans">
              {isCapturing ? "টেকনিক্যাল প্রসেস চলছে..." : "মফিজ আপনার স্ক্রিন দেখতে পারবে এবং সুক্ষ্মভাবে বিশ্লেষণ করতে পারবে।"}
            </p>
          </div>
          <button 
            id="start-broadcast-btn" 
            onClick={startScreenShare} 
            disabled={isCapturing}
            className={`px-8 py-4 rounded-xl bg-neon-cyan text-dark-bg font-bold uppercase text-sm tracking-widest shadow-[0_0_20px_rgba(0,255,255,0.4)] font-display ${isCapturing ? 'opacity-50 cursor-not-allowed' : 'hover:scale-105 active:scale-95 transition-transform'}`}
          >
            {isCapturing ? "Capturing..." : "Start Broadcast"}
          </button>
        </>
      )}
    </motion.div>
  );
}

function FilesTab({ onUpload }: any) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) {
      setSelectedFile(e.target.files[0]);
    }
  };

  const upload = () => {
    if (selectedFile) {
      const reader = new FileReader();
      reader.onload = (e) => {
        const result = e.target?.result as string;
        const base64 = result.split(',')[1];
        onUpload(`Analyze this file: ${selectedFile.name}`, { mimeType: selectedFile.type, data: base64 });
        setSelectedFile(null);
      };
      reader.readAsDataURL(selectedFile);
    }
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="h-full flex flex-col p-8 items-center justify-center space-y-8 text-center text-neon-pink">
      <div className="w-32 h-32 rounded-3xl border-2 border-neon-pink/50 flex items-center justify-center bg-neon-pink/5 rotate-3">
        <FileText size={48} />
      </div>
      <div className="space-y-2">
        <h2 className="text-xl font-display uppercase tracking-widest">Neural Vault</h2>
        <p className="text-sm text-gray-400 max-w-xs">{selectedFile ? `Selected: ${selectedFile.name}` : "Upload intel for deep analysis."}</p>
      </div>
      <div className="flex flex-col gap-3 w-full max-w-xs">
        <label className="cursor-pointer px-8 py-3 rounded-xl border border-neon-pink border-dashed text-sm font-mono uppercase font-bold text-center hover:bg-neon-pink/10 transition-colors">
          {selectedFile ? "Modify Intel" : "Select Data"}
          <input type="file" className="hidden" onChange={handleFileChange} />
        </label>
        {selectedFile && (
          <button onClick={upload} className="px-8 py-3 rounded-xl bg-neon-pink text-white font-bold uppercase text-sm tracking-widest shadow-[0_0_20px_rgba(255,0,255,0.4)]">
            Initialize Analysis
          </button>
        )}
      </div>
    </motion.div>
  );
}

function SettingsTab({ apiKey, setApiKey, voiceSpeed, setVoiceSpeed, clearHistory }: any) {
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="h-full flex flex-col p-6 space-y-6 overflow-y-auto">
      <h2 className="text-2xl font-display uppercase tracking-widest text-neon-green border-b border-neon-green/20 pb-4">Control Center</h2>
      
      <div className="space-y-4">
        <div className="p-1.5 bg-black/50 border border-white/10 rounded-2xl">
          <div className="grid grid-cols-2 gap-1">
            <button className="p-3 bg-neon-green text-black rounded-xl font-bold font-display text-sm">Text Mode</button>
            <button className="p-3 hover:bg-white/5 text-gray-500 rounded-xl font-bold font-display text-sm">Adv Mode</button>
          </div>
        </div>
        
        <div className="space-y-2">
          <div className="flex justify-between items-end">
            <label className="text-[10px] font-mono font-bold uppercase text-gray-500">Neural API Key</label>
            <a 
              href="https://aistudio.google.com/app/apikey" 
              target="_blank" 
              rel="noopener noreferrer"
              className="text-[10px] font-mono font-bold uppercase text-neon-green hover:underline decoration-dotted"
            >
              Get Key Here {'>'}
            </a>
          </div>
          <input 
            type="password" 
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="Paste your Gemini API key"
            className="w-full bg-white/5 border border-white/10 rounded-xl p-3 text-sm focus:border-neon-green focus:outline-none transition-colors"
          />
        </div>

        <div className="space-y-3">
          <label className="text-[10px] font-mono font-bold uppercase text-gray-500">Neural Speed (TTS)</label>
          <div className="flex items-center gap-4">
            <input 
              type="range" 
              min="0.5" 
              max="2" 
              step="0.1" 
              value={voiceSpeed}
              onChange={(e) => setVoiceSpeed(parseFloat(e.target.value))}
              className="flex-1 accent-neon-green"
            />
            <span className="text-mono font-bold text-neon-green w-10">{voiceSpeed}x</span>
          </div>
        </div>

        <div className="pt-4 space-y-3">
          <button 
            onClick={clearHistory}
            className="w-full flex items-center justify-center gap-2 p-3 rounded-xl bg-white/5 border border-white/10 text-sm font-bold uppercase tracking-widest text-gray-400 hover:text-white hover:bg-white/10 transition-all"
          >
            <X size={16} />
            Purge Neural History
          </button>
          
          <div className="p-4 rounded-2xl glass-morphism border border-white/10 space-y-2">
            <h3 className="text-xs font-mono font-bold text-neon-green uppercase">Mofiz AI Portal</h3>
            <p className="text-[10px] text-gray-400 leading-relaxed uppercase tracking-tighter">
              Mofiz AI Web-App Edition. এটি একটি শক্তিশালী অ্যাপ যা ব্রাউজারে চলে। 
              আপনার ফোনের হোম স্ক্রিনে অ্যাপ হিসেবে যোগ করতে ব্রাউজার মেনু থেকে "Add to Home Screen" সিলেক্ট করুন।
            </p>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

