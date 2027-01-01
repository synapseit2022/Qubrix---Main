import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useAccessControl } from '../context/AccessControlContext.tsx';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import type {
  QuestionnaireAnalyticsDto,
  QuestionnaireAudience,
  QuestionnaireCategory,
  QuestionnaireDto,
  QuestionnaireQuestionDto,
  QuestionnaireSubTab,
  QuestionType,
} from '../types/operations.ts';

export interface QuestionnairesViewProps {
  activeSubTab: QuestionnaireSubTab;
}

export const QuestionnairesView: React.FC<QuestionnairesViewProps> = ({ activeSubTab }) => {
  const { getToken } = useAuth();
  const { isAdmin } = useAccessControl();

  const [items, setItems] = useState<QuestionnaireDto[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [analytics, setAnalytics] = useState<QuestionnaireAnalyticsDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Member answer state keyed by [questionnaireId][questionId]
  const [draftAnswers, setDraftAnswers] = useState<
    Record<number, Record<string, string | string[] | number | boolean>>
  >({});

  // Admin Builder state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<QuestionnaireCategory>('onboarding');
  const [targetAudience, setTargetAudience] = useState<QuestionnaireAudience>('all');
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [questions, setQuestions] = useState<
    Array<{ id: string; prompt: string; type: QuestionType; required: boolean; optionsText: string }>
  >([
    {
      id: 'q_1',
      prompt: 'How valuable are daily alerts in your workflow?',
      type: 'rating_1_5',
      required: true,
      optionsText: '',
    },
  ]);

  const loadQuestionnaires = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/questionnaires', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load questionnaires');
      const list = (json.questionnaires || []) as QuestionnaireDto[];
      setItems(list);
      if (list.length > 0) {
        setSelectedId((prev) => (prev && list.some((q) => q.id === prev) ? prev : list[0].id));
      }
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load questionnaires.',
      });
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    loadQuestionnaires();
  }, [loadQuestionnaires]);

  const loadAnalytics = useCallback(
    async (id: number) => {
      if (!isAdmin) return;
      try {
        const token = await getToken();
        const res = await siteFetch(`/api/admin/questionnaires/${id}/analytics`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const json = (await res.json()) as QuestionnaireAnalyticsDto;
        setAnalytics(json);
      } catch {
        // ignore analytics fetch error
      }
    },
    [getToken, isAdmin]
  );

  useEffect(() => {
    if (activeSubTab === 'analytics' && selectedId && isAdmin) {
      loadAnalytics(selectedId);
    }
  }, [activeSubTab, selectedId, isAdmin, loadAnalytics]);

  const selectedQ = items.find((q) => q.id === selectedId) || items[0] || null;

  const setAnswer = (qId: number, questionId: string, val: string | string[] | number | boolean) => {
    setDraftAnswers((prev) => ({
      ...prev,
      [qId]: {
        ...(prev[qId] || {}),
        [questionId]: val,
      },
    }));
  };

  const handleSubmitResponse = async (q: QuestionnaireDto) => {
    setBusy(true);
    setNotice(null);
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/questionnaires/${q.id}/submit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ answers: draftAnswers[q.id] || {} }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Submission failed');
      setNotice({ type: 'ok', text: `Thank you! Response recorded for "${q.title}".` });
      await loadQuestionnaires();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to submit response.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateQuestionnaire = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const token = await getToken();
      const formattedQuestions: QuestionnaireQuestionDto[] = questions
        .filter((q) => q.prompt.trim())
        .map((q, idx) => ({
          id: q.id || `q_${idx + 1}`,
          prompt: q.prompt.trim(),
          type: q.type,
          required: q.required,
          options:
            q.type === 'single_choice' || q.type === 'multi_choice'
              ? q.optionsText
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean)
              : undefined,
        }));

      const res = await siteFetch('/api/admin/questionnaires', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title,
          description,
          category,
          targetAudience,
          allowMultiple,
          questions: formattedQuestions,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to publish questionnaire');
      setTitle('');
      setDescription('');
      setNotice({ type: 'ok', text: 'Questionnaire published to selected member audience.' });
      await loadQuestionnaires();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to publish questionnaire.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = () => {
    if (!analytics) return;
    const headers = [
      'Email',
      'Package',
      'Submitted At',
      ...analytics.questionnaire.questions.map((q) => q.prompt),
    ];
    const rows = analytics.responses.map((r) => [
      r.userEmail,
      r.userPackageSlug,
      r.submittedAt,
      ...analytics.questionnaire.questions.map((q) => {
        const val = r.answers[q.id];
        return Array.isArray(val) ? val.join('; ') : String(val ?? '');
      }),
    ]);
    const csv = [headers, ...rows]
      .map((line) => line.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `questionnaire_${analytics.questionnaire.id}_responses.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const headingByTab: Record<QuestionnaireSubTab, string> = {
    member: 'Member Questionnaires & Feedback Surveys',
    builder: 'Questionnaire Builder & Survey Controls',
    analytics: 'Questionnaire Response Analytics',
  };

  return (
    <div className="space-y-6">
      <section className="p-5 sm:p-6 rounded-xl qb-panel flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
            <ClipboardCheck className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400" />
            <span>Member Questionnaires</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{items.length} forms available</span>
          </div>
          <h2 className="text-xl font-display font-bold text-slate-900 dark:text-slate-50 mt-0.5">
            {headingByTab[activeSubTab]}
          </h2>
        </div>

        <button
          type="button"
          onClick={() => {
            loadQuestionnaires();
            if (activeSubTab === 'analytics' && selectedId) loadAnalytics(selectedId);
          }}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] bg-white dark:bg-white/[0.03] text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Sync</span>
        </button>
      </section>

      {notice && (
        <div
          className={`px-4 py-2.5 rounded-lg border text-xs flex items-center justify-between ${
            notice.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
          }`}
        >
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} className="underline ml-3">
            Dismiss
          </button>
        </div>
      )}

      {/* SUB-VIEW 1: MEMBER QUESTIONNAIRES */}
      {activeSubTab === 'member' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <aside className="lg:col-span-4 p-4 rounded-xl qb-panel space-y-2.5 h-fit">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Active Surveys ({items.filter((q) => q.isActive).length})
            </div>
            {items.filter((q) => q.isActive).length === 0 ? (
              <div className="py-6 text-xs text-slate-500">No active questionnaires right now.</div>
            ) : (
              items
                .filter((q) => q.isActive)
                .map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setSelectedId(q.id)}
                    className={`w-full text-left p-3 rounded-lg border transition-colors ${
                      selectedQ?.id === q.id
                        ? 'border-sky-500/40 bg-sky-500/10'
                        : 'border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14]'
                    }`}
                  >
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {q.title}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 mt-1 flex items-center justify-between">
                      <span>
                        {q.questions.length} Qs · {q.category}
                      </span>
                      <span
                        className={
                          q.userSubmitted ? 'text-emerald-600 dark:text-emerald-400' : 'text-sky-600 dark:text-sky-400'
                        }
                      >
                        {q.userSubmitted ? 'Completed' : 'Pending'}
                      </span>
                    </div>
                  </button>
                ))
            )}
          </aside>

          <section className="lg:col-span-8 p-5 sm:p-6 rounded-xl qb-panel space-y-5">
            {selectedQ ? (
              <>
                <div className="border-b border-slate-200 dark:border-white/[0.08] pb-4">
                  <div className="text-[11px] font-mono text-slate-500">
                    {selectedQ.category.toUpperCase()} · Audience: {selectedQ.targetAudience.toUpperCase()}
                  </div>
                  <h3 className="text-lg font-display font-bold text-slate-900 dark:text-slate-50 mt-1">
                    {selectedQ.title}
                  </h3>
                  {selectedQ.description && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                      {selectedQ.description}
                    </p>
                  )}
                </div>

                {selectedQ.userSubmitted && !selectedQ.allowMultiple ? (
                  <div className="p-4 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      You completed this questionnaire
                      {selectedQ.userLastSubmittedAt
                        ? ` on ${new Date(selectedQ.userLastSubmittedAt).toLocaleString()}`
                        : ''}
                      . Thank you for helping shape the platform.
                    </span>
                  </div>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleSubmitResponse(selectedQ);
                    }}
                    className="space-y-4 text-xs"
                  >
                    {selectedQ.questions.map((question, idx) => {
                      const val = draftAnswers[selectedQ.id]?.[question.id];
                      return (
                        <div
                          key={question.id}
                          className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] space-y-2.5"
                        >
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {idx + 1}. {question.prompt}{' '}
                            {question.required && <span className="text-rose-500">*</span>}
                          </div>

                          {question.type === 'text' && (
                            <textarea
                              rows={3}
                              required={question.required}
                              value={typeof val === 'string' ? val : ''}
                              onChange={(e) => setAnswer(selectedQ.id, question.id, e.target.value)}
                              placeholder="Enter your answer..."
                              className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                            />
                          )}

                          {question.type === 'rating_1_5' && (
                            <div className="flex flex-wrap gap-2 font-mono">
                              {[1, 2, 3, 4, 5].map((num) => (
                                <button
                                  key={num}
                                  type="button"
                                  onClick={() => setAnswer(selectedQ.id, question.id, num)}
                                  className={`px-3.5 py-2 rounded-lg border font-semibold transition-colors ${
                                    val === num
                                      ? 'border-sky-500 bg-sky-600 text-white'
                                      : 'border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#06090F]'
                                  }`}
                                >
                                  {num} / 5
                                </button>
                              ))}
                            </div>
                          )}

                          {question.type === 'boolean' && (
                            <div className="flex gap-2">
                              {[
                                { label: 'Yes', v: true },
                                { label: 'No', v: false },
                              ].map((opt) => (
                                <button
                                  key={opt.label}
                                  type="button"
                                  onClick={() => setAnswer(selectedQ.id, question.id, opt.v)}
                                  className={`px-4 py-2 rounded-lg border font-semibold ${
                                    val === opt.v
                                      ? 'border-sky-500 bg-sky-600 text-white'
                                      : 'border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#06090F]'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          )}

                          {question.type === 'single_choice' && (
                            <div className="space-y-1.5">
                              {(question.options || []).map((opt) => (
                                <label
                                  key={opt}
                                  className="flex items-center gap-2 p-2 rounded-lg border border-slate-200 dark:border-white/[0.06] bg-white dark:bg-[#06090F] cursor-pointer"
                                >
                                  <input
                                    type="radio"
                                    name={`q_${selectedQ.id}_${question.id}`}
                                    checked={val === opt}
                                    onChange={() => setAnswer(selectedQ.id, question.id, opt)}
                                  />
                                  <span>{opt}</span>
                                </label>
                              ))}
                            </div>
                          )}

                          {question.type === 'multi_choice' && (
                            <div className="space-y-1.5">
                              {(question.options || []).map((opt) => {
                                const arr = Array.isArray(val) ? val : [];
                                const checked = arr.includes(opt);
                                return (
                                  <label
                                    key={opt}
                                    className="flex items-center gap-2 p-2 rounded-lg border border-slate-200 dark:border-white/[0.06] bg-white dark:bg-[#06090F] cursor-pointer"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => {
                                        const next = checked
                                          ? arr.filter((x) => x !== opt)
                                          : [...arr, opt];
                                        setAnswer(selectedQ.id, question.id, next);
                                      }}
                                    />
                                    <span>{opt}</span>
                                  </label>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    <button
                      type="submit"
                      disabled={busy}
                      className="px-5 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold"
                    >
                      {busy ? 'Submitting...' : 'Submit Questionnaire'}
                    </button>
                  </form>
                )}
              </>
            ) : (
              <div className="py-12 text-center text-xs text-slate-500">
                Select a questionnaire from the list.
              </div>
            )}
          </section>
        </div>
      )}

      {/* SUB-VIEW 2: ADMIN QUESTIONNAIRE BUILDER */}
      {activeSubTab === 'builder' && isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-7 p-5 rounded-xl qb-panel space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Create New Member Questionnaire
            </h3>
            <form onSubmit={handleCreateQuestionnaire} className="space-y-3 text-xs">
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Questionnaire Title"
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
              />
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Short description for members..."
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
              />
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as QuestionnaireCategory)}
                  className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                >
                  <option value="onboarding">Onboarding</option>
                  <option value="product">Product Feedback</option>
                  <option value="trading_profile">Member Profile</option>
                  <option value="satisfaction">CSAT / NPS</option>
                </select>
                <select
                  value={targetAudience}
                  onChange={(e) => setTargetAudience(e.target.value as QuestionnaireAudience)}
                  className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                >
                  <option value="all">All Members</option>
                  <option value="free">Free Tier</option>
                  <option value="pro">Pro Tier</option>
                  <option value="vip">VIP Tier</option>
                </select>
                <label className="inline-flex items-center gap-2 px-2">
                  <input
                    type="checkbox"
                    checked={allowMultiple}
                    onChange={(e) => setAllowMultiple(e.target.checked)}
                  />
                  <span>Allow re-submit</span>
                </label>
              </div>

              <div className="space-y-2.5 pt-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    Questions ({questions.length})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setQuestions((p) => [
                        ...p,
                        {
                          id: `q_${p.length + 1}_${Date.now().toString(36).slice(-3)}`,
                          prompt: '',
                          type: 'text',
                          required: true,
                          optionsText: '',
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-sky-500/35 text-sky-600 dark:text-sky-300 font-semibold"
                  >
                    <Plus className="w-3 h-3" /> Add Question
                  </button>
                </div>

                {questions.map((q, idx) => (
                  <div
                    key={q.id}
                    className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] space-y-2"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-slate-500">Q{idx + 1}</span>
                      <input
                        type="text"
                        required
                        value={q.prompt}
                        onChange={(e) =>
                          setQuestions((p) =>
                            p.map((x, i) => (i === idx ? { ...x, prompt: e.target.value } : x))
                          )
                        }
                        placeholder="Question prompt..."
                        className="flex-1 px-2.5 py-1.5 rounded bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                      />
                      {questions.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setQuestions((p) => p.filter((_, i) => i !== idx))}
                          className="p-1 text-slate-400 hover:text-rose-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={q.type}
                        onChange={(e) =>
                          setQuestions((p) =>
                            p.map((x, i) =>
                              i === idx ? { ...x, type: e.target.value as QuestionType } : x
                            )
                          )
                        }
                        className="px-2 py-1 rounded bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                      >
                        <option value="text">Free Text</option>
                        <option value="single_choice">Single Choice</option>
                        <option value="multi_choice">Multi Choice</option>
                        <option value="rating_1_5">Rating (1–5)</option>
                        <option value="boolean">Yes / No</option>
                      </select>
                      <label className="inline-flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={q.required}
                          onChange={(e) =>
                            setQuestions((p) =>
                              p.map((x, i) =>
                                i === idx ? { ...x, required: e.target.checked } : x
                              )
                            )
                          }
                        />
                        Required
                      </label>
                      {(q.type === 'single_choice' || q.type === 'multi_choice') && (
                        <input
                          type="text"
                          value={q.optionsText}
                          onChange={(e) =>
                            setQuestions((p) =>
                              p.map((x, i) =>
                                i === idx ? { ...x, optionsText: e.target.value } : x
                              )
                            )
                          }
                          placeholder="Comma-separated options (e.g. Option A, Option B)"
                          className="flex-1 min-w-[200px] px-2.5 py-1 rounded bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                        />
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold"
              >
                Publish Questionnaire
              </button>
            </form>
          </section>

          <section className="lg:col-span-5 p-5 rounded-xl qb-panel space-y-3 h-fit">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Manage Questionnaires ({items.length})
            </h3>
            <div className="space-y-2.5">
              {items.map((q) => (
                <div
                  key={q.id}
                  className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] space-y-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {q.title}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                        {q.questions.length} Qs · {q.responseCount ?? 0} responses ·{' '}
                        {q.targetAudience.toUpperCase()}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          const token = await getToken();
                          await siteFetch(`/api/admin/questionnaires/${q.id}/toggle`, {
                            method: 'PATCH',
                            headers: {
                              'Content-Type': 'application/json',
                              Authorization: `Bearer ${token}`,
                            },
                            body: JSON.stringify({ isActive: !q.isActive }),
                          });
                          loadQuestionnaires();
                        }}
                        className={`px-2 py-1 rounded border text-[10px] font-mono uppercase ${
                          q.isActive
                            ? 'border-emerald-500/35 text-emerald-600 dark:text-emerald-400'
                            : 'border-slate-300 dark:border-white/[0.15] text-slate-500'
                        }`}
                      >
                        {q.isActive ? 'Active' : 'Paused'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const token = await getToken();
                          await siteFetch(`/api/admin/questionnaires/${q.id}`, {
                            method: 'DELETE',
                            headers: { Authorization: `Bearer ${token}` },
                          });
                          loadQuestionnaires();
                        }}
                        className="p-1 text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* SUB-VIEW 3: QUESTIONNAIRE RESPONSE ANALYTICS */}
      {activeSubTab === 'analytics' && isAdmin && (
        <div className="space-y-6">
          <section className="p-5 rounded-xl qb-panel flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <BarChart3 className="w-4 h-4 text-sky-500" />
              <select
                value={selectedId ?? ''}
                onChange={(e) => setSelectedId(Number(e.target.value))}
                className="px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
              >
                {items.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.title} ({q.responseCount ?? 0} responses)
                  </option>
                ))}
              </select>
            </div>
            {analytics && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/15 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV ({analytics.totalResponses})
              </button>
            )}
          </section>

          {analytics ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {analytics.questionSummaries.map((qs) => (
                <section key={qs.questionId} className="p-5 rounded-xl qb-panel space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {qs.prompt}
                    </h4>
                    <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
                      {qs.totalAnswers} answers
                      {qs.averageRating !== undefined ? ` · Avg ${qs.averageRating}/5` : ''}
                    </span>
                  </div>

                  {qs.optionCounts && (
                    <div className="space-y-2">
                      {qs.optionCounts.map((opt) => (
                        <div key={opt.label} className="space-y-1 text-xs">
                          <div className="flex justify-between">
                            <span className="text-slate-700 dark:text-slate-300">{opt.label}</span>
                            <span className="font-mono tabular-nums text-slate-500">
                              {opt.count} ({opt.pct}%)
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
                            <div
                              className="h-full bg-sky-500"
                              style={{ width: `${opt.pct}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {qs.recentTextAnswers && (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto text-xs">
                      {qs.recentTextAnswers.length === 0 ? (
                        <div className="text-slate-500">No text responses yet.</div>
                      ) : (
                        qs.recentTextAnswers.map((txt, i) => (
                          <div
                            key={i}
                            className="p-2.5 rounded bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.06] text-slate-700 dark:text-slate-200"
                          >
                            {txt}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </section>
              ))}
            </div>
          ) : (
            <div className="p-8 rounded-xl qb-panel text-center text-xs text-slate-500">
              Select a questionnaire to view aggregated response analytics.
            </div>
          )}
        </div>
      )}
    </div>
  );
};
