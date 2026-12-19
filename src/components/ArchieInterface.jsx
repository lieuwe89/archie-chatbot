// src/components/ArchieInterface.jsx
import React, { useState, useEffect, useRef } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { useTranslation } from 'react-i18next'
import i18n from '../i18n/index.js'
import { api } from '../utils/api'
import { History, ExternalLink, Loader2, Send, ChevronDown, ChevronUp, Search } from 'lucide-react'

function getOrCreateSessionId() {
  let id = sessionStorage.getItem('archie-session-id')
  if (!id) {
    id = crypto.randomUUID()
    sessionStorage.setItem('archie-session-id', id)
  }
  return id
}

const LanguageToggle = () => {
  const { t } = useTranslation()
  const [lang, setLang] = useState(i18n.language)

  const toggle = () => {
    const next = lang === 'nl' ? 'en' : 'nl'
    i18n.changeLanguage(next)
    localStorage.setItem('archie-language', next)
    setLang(next)
  }

  return (
    <button
      onClick={toggle}
      className="ml-auto text-xs font-bold uppercase tracking-wide px-3 py-1.5 bg-ga-pink text-ga-purple hover:bg-white transition-colors"
      title={t('language.switchTo')}
    >
      {t('language.switchTo')}
    </button>
  )
}

const ArchieInterface = () => {
  const { t } = useTranslation()

  const [messages, setMessages] = useState(() => [{
    type: 'assistant',
    content: i18n.t('archie.welcome'),
    timestamp: new Date(),
    toolCalls: []
  }])
  const [input, setInput] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const sessionIdRef = useRef(null)
  const messagesEndRef = useRef(null)

  useEffect(() => {
    sessionIdRef.current = getOrCreateSessionId()
  }, [])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  // Update welcome message when language changes
  useEffect(() => {
    const handleLanguageChange = () => {
      setMessages(prev => {
        if (prev.length === 1 && prev[0].type === 'assistant') {
          return [{ ...prev[0], content: i18n.t('archie.welcome') }]
        }
        return prev
      })
    }
    i18n.on('languageChanged', handleLanguageChange)
    return () => i18n.off('languageChanged', handleLanguageChange)
  }, [])

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!input.trim() || isLoading) return

    const userMessage = input
    setInput('')
    setMessages(prev => [...prev, {
      type: 'user',
      content: userMessage,
      timestamp: new Date(),
      toolCalls: []
    }])
    setIsLoading(true)

    try {
      const response = await api.archie.chat(userMessage, sessionIdRef.current)
      let finalContent = response.reply
      
      // If the reply is empty, but we had tool calls, maybe the model just forgot to summarize
      if (!finalContent && response.toolCalls?.length > 0) {
        finalContent = "Ik heb de zoekopdrachten uitgevoerd, maar kon geen samenvatting genereren. Controleer de zoekresultaten hierboven."
      } else if (!finalContent) {
        finalContent = t('archie.noResponse')
      }

      setMessages(prev => [...prev, {
        type: 'assistant',
        content: finalContent,
        timestamp: new Date(),
        toolCalls: response.toolCalls || []
      }])
    } catch (error) {
      console.error('Archie Chat Error:', error)
      setMessages(prev => [...prev, {
        type: 'assistant',
        content: error?.message ? `${t('archie.errorMessage')} (${error.message})` : t('archie.errorMessage'),
        timestamp: new Date(),
        toolCalls: []
      }])
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="flex flex-col h-full bg-muted/40 dark:bg-background">
      {/* Header */}
      <div className="flex items-center px-6 py-4 bg-ga-purple text-white">
        <div className="w-11 h-11 rounded-full bg-ga-pink flex items-center justify-center mr-3 shrink-0">
          <History className="w-6 h-6 text-ga-purple" />
        </div>
        <div>
          <h1 className="text-2xl font-bold uppercase tracking-wide leading-none">{t('archie.title')}</h1>
          <p className="text-xs text-white/80 mt-1">{t('archie.subtitle')}</p>
        </div>
        <LanguageToggle />
      </div>

      {/* Chat Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        {messages.map((msg, idx) => (
          <div key={idx} className={`flex ${msg.type === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] sm:max-w-2xl p-4 ${
              msg.type === 'user'
                ? 'bg-primary text-primary-foreground'
                : 'bg-card text-card-foreground border-l-4 border-ga-pink shadow-sm'
            }`}>
              {msg.toolCalls?.length > 0 && <ToolCallList toolCalls={msg.toolCalls} />}
              {msg.type === 'assistant' ? (
                <div className="text-sm leading-relaxed prose prose-sm dark:prose-invert max-w-none
                  prose-p:my-0.5 prose-p:leading-relaxed
                  prose-a:text-primary prose-a:font-semibold prose-a:underline prose-a:decoration-ga-pink prose-a:decoration-2 prose-a:underline-offset-2 hover:prose-a:bg-ga-pink hover:prose-a:text-ga-purple
                  prose-headings:text-primary prose-headings:uppercase
                  prose-strong:text-foreground
                  prose-li:my-0">
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      a: ({ node, ...props }) => (
                        <a {...props} target="_blank" rel="noopener noreferrer" />
                      )
                    }}
                  >
                    {msg.content}
                  </ReactMarkdown>
                </div>
              ) : (
                <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.content}</p>
              )}
              <p className="text-[10px] mt-2 opacity-50 text-right">
                {msg.timestamp.toLocaleTimeString()}
              </p>
            </div>
          </div>
        ))}

        {isLoading && (
          <div className="flex justify-start">
            <div className="bg-card border-l-4 border-ga-pink p-4 shadow-sm flex items-center space-x-2">
              <Loader2 className="w-4 h-4 animate-spin text-primary" />
              <span className="text-sm text-muted-foreground">{t('archie.searchingVaults')}</span>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input Area */}
      <div className="p-4 bg-card border-t border-border">
        <form onSubmit={handleSubmit} className="max-w-4xl mx-auto relative">
          <input
            type="text"
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder={t('archie.placeholder')}
            className="w-full pl-4 pr-14 py-3 bg-background text-foreground border border-input focus:border-primary focus:ring-2 focus:ring-primary"
            disabled={isLoading}
          />
          <button
            type="submit"
            disabled={isLoading || !input.trim()}
            className="absolute right-1 top-1/2 -translate-y-1/2 p-2.5 bg-primary hover:bg-ga-purple-dark disabled:opacity-50 text-primary-foreground transition-colors"
          >
            {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
          </button>
        </form>
        <p className="text-[11px] text-center text-muted-foreground mt-2">
          {t('archie.tip')}
        </p>
      </div>
    </div>
  )
}

const ToolCallList = ({ toolCalls }) => {
  const { t } = useTranslation()
  const hasImages = toolCalls.some(tc => tc.result?.records?.some(r => r.thumbnail))
  const [expanded, setExpanded] = useState(hasImages)

  const labelFor = (name) => ({
    searchAlleGroningers: t('archie.searchAlleGroningers'),
    searchBeeldbank: t('archie.searchBeeldbank'),
    searchInventories: t('archie.searchInventories'),
    searchArchieCatalog: t('archie.searchArchieCatalog'),
    searchGroningerarchieven: t('archie.searchGroningerarchieven'),
    searchOpenArch: t('archie.searchOpenArch'),
    searchPoparchiefGroningen: t('archie.searchPoparchiefGroningen'),
    searchFilmbankGroningen: t('archie.searchFilmbankGroningen'),
    searchGroningerkentekens: t('archie.searchGroningerkentekens')
  }[name] || t('archie.calledTool', { name }))

  return (
    <div className="mb-3 border border-ga-pink overflow-hidden">
      <button
        onClick={() => setExpanded(e => !e)}
        className="w-full flex items-center justify-between px-3 py-2 bg-ga-pink text-ga-purple text-xs font-semibold hover:bg-ga-pink/80 transition-colors"
      >
        <span className="flex items-center gap-1.5">
          <Search className="w-3 h-3" />
          {t('archie.searchesPerformed', { count: toolCalls.length })}
        </span>
        {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
      </button>
      {expanded && (
        <div className="divide-y divide-border">
          {toolCalls.map((tc, i) => (
            <div key={i} className="px-3 py-2 bg-card">
              <p className="text-xs font-semibold text-foreground">{labelFor(tc.name)}</p>
              <p className="text-[11px] text-muted-foreground mt-0.5 font-mono">
                {JSON.stringify(tc.args)}
              </p>
              {Array.isArray(tc.result?.records) && tc.result.records.length > 0 && (
                <div className="mt-1.5 space-y-1.5">
                  {tc.result.records.map((item, j) => (
                    item.thumbnail ? (
                      <a key={j} href={item.url} target="_blank" rel="noopener noreferrer"
                        className="flex items-start gap-2 p-1 hover:bg-accent transition-colors">
                        <img src={item.thumbnail} alt={item.title}
                          className="w-14 h-14 object-cover shrink-0 bg-muted" />
                        <div className="flex-1 min-w-0">
                          <p className="text-[11px] font-semibold text-foreground line-clamp-2">{item.title}</p>
                          {item.date && <p className="text-[10px] text-muted-foreground mt-0.5">{item.date}</p>}
                          {item.creator && <p className="text-[10px] text-muted-foreground">{item.creator}</p>}
                        </div>
                        <ExternalLink className="w-3 h-3 text-primary shrink-0 mt-0.5" />
                      </a>
                    ) : (
                      <div key={j} className="flex items-center justify-between text-[11px]">
                        <span className="text-muted-foreground truncate pr-2">{item.title}</span>
                        {item.url && (
                          <a href={item.url} target="_blank" rel="noopener noreferrer" className="text-primary hover:text-ga-purple-dark shrink-0">
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    )
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default ArchieInterface
