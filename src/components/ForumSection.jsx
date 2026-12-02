import React, { useState, useMemo } from 'react';
import {
  MessageSquare,
  Send,
  ImagePlus,
  Pin,
  Trash2,
  Clock,
  Sparkles,
  ChevronDown,
  ChevronUp,
  X,
  Loader2,
  PenSquare
} from 'lucide-react';
import { getAvatarColor, shortenClassName, formatForumTime } from '../utils/dateUtils';

const FORUM_TAGS = ['全部话题', '约局捞人', '桌游安利', '战报复盘', '规则提问', '闲聊水贴'];
const POST_TAGS = ['约局捞人', '桌游安利', '战报复盘', '规则提问', '闲聊水贴'];

const TAG_STYLES = {
  '约局捞人': 'bg-emerald-100 text-emerald-800',
  '桌游安利': 'bg-indigo-100 text-indigo-800',
  '战报复盘': 'bg-amber-100 text-amber-900',
  '规则提问': 'bg-cyan-100 text-cyan-800',
  '闲聊水贴': 'bg-slate-100 text-slate-700'
};

async function compressImageToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 960;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export default function ForumSection({
  posts,
  sortMode,
  onChangeSort,
  currentUser,
  adminToken,
  ensureLoggedIn,
  onRefreshForum,
  notify
}) {
  const [tagFilter, setTagFilter] = useState('全部话题');
  const [showComposer, setShowComposer] = useState(false);
  const [postTag, setPostTag] = useState('约局捞人');
  const [postTitle, setPostTitle] = useState('');
  const [postContent, setPostContent] = useState('');
  const [postImageB64, setPostImageB64] = useState('');
  const [submittingPost, setSubmittingPost] = useState(false);

  // Per-post UI states
  const [expandedPostIds, setExpandedPostIds] = useState({});
  const [replyOpenPostId, setReplyOpenPostId] = useState(null);
  const [replyToName, setReplyToName] = useState('');
  const [replyText, setReplyText] = useState('');
  const [submittingReply, setSubmittingReply] = useState(false);
  const [lightboxImg, setLightboxImg] = useState('');

  const filteredPosts = useMemo(() => {
    if (tagFilter === '全部话题') return posts;
    return posts.filter(p => p.tag === tagFilter);
  }, [posts, tagFilter]);

  const handleOpenComposer = () => {
    if (!ensureLoggedIn()) return;
    setShowComposer(true);
  };

  const handleSelectImage = async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const b64 = await compressImageToBase64(file);
      setPostImageB64(b64);
    } catch {
      notify('图片读取失败，请换一张重试', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleCreatePost = async e => {
    e.preventDefault();
    if (!ensureLoggedIn()) return;
    if (!postTitle.trim() || !postContent.trim()) {
      notify('请填写帖子标题与内容', 'error');
      return;
    }
    setSubmittingPost(true);
    try {
      const res = await fetch('/api/forum/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberId: currentUser.id,
          tag: postTag,
          title: postTitle.trim(),
          content: postContent.trim(),
          imageBase64: postImageB64
        })
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || '发帖失败', 'error');
        return;
      }
      setPostTitle('');
      setPostContent('');
      setPostImageB64('');
      setShowComposer(false);
      notify('帖子发布成功！', 'success');
      onRefreshForum();
    } catch {
      notify('网络请求失败', 'error');
    } finally {
      setSubmittingPost(false);
    }
  };

  const handleStartReply = (postId, targetAuthor = '') => {
    if (!ensureLoggedIn()) return;
    setReplyOpenPostId(postId);
    setReplyToName(targetAuthor);
    setReplyText('');
  };

  const handleSubmitReply = async postId => {
    if (!ensureLoggedIn()) return;
    if (!replyText.trim()) return;
    setSubmittingReply(true);
    try {
      const res = await fetch(`/api/forum/posts/${postId}/replies`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberId: currentUser.id,
          replyToName,
          content: replyText.trim()
        })
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || '回帖失败', 'error');
        return;
      }
      setReplyText('');
      setReplyToName('');
      setReplyOpenPostId(null);
      setExpandedPostIds(prev => ({ ...prev, [postId]: true }));
      notify('回帖成功！', 'success');
      onRefreshForum();
    } catch {
      notify('网络异常', 'error');
    } finally {
      setSubmittingReply(false);
    }
  };

  const handleDeletePost = async post => {
    if (!window.confirm(`确定删除帖子《${post.title}》吗？`)) return;
    try {
      const res = await fetch(`/api/forum/posts/${post.id}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          ...(adminToken ? { 'X-Admin-Token': adminToken } : {})
        },
        body: JSON.stringify({ memberId: currentUser?.id })
      });
      if (res.ok) {
        notify('帖子已删除', 'info');
        onRefreshForum();
      }
    } catch {
      notify('删除失败', 'error');
    }
  };

  const handleDeleteReply = async reply => {
    if (!window.confirm('确定删除这条回复吗？')) return;
    try {
      const res = await fetch(`/api/forum/replies/${reply.id}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          ...(adminToken ? { 'X-Admin-Token': adminToken } : {})
        },
        body: JSON.stringify({ memberId: currentUser?.id })
      });
      if (res.ok) {
        notify('回复已删除', 'info');
        onRefreshForum();
      }
    } catch {
      notify('删除失败', 'error');
    }
  };

  const handleTogglePin = async post => {
    try {
      const res = await fetch(`/api/admin/forum/posts/${post.id}/pin`, {
        method: 'POST',
        headers: { 'X-Admin-Token': adminToken }
      });
      if (res.ok) {
        onRefreshForum();
      }
    } catch {}
  };

  return (
    <section id="club-forum" className="mt-10 pt-8 border-t border-slate-200/90">
      {/* Forum Header & Sort Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs shrink-0">
            <MessageSquare className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              社团交流论坛
              <span className="ml-2 text-xs font-semibold text-slate-500">({posts.length} 帖)</span>
            </h2>
            <p className="text-xs text-slate-500">求拼车捞人 · 桌游安利 · 战报复盘 · 规则答疑</p>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2">
          {/* Sort Switcher: Default Latest Reply */}
          <div className="inline-flex rounded-xl bg-slate-200/80 p-1">
            <button
              type="button"
              onClick={() => onChangeSort('reply')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                sortMode === 'reply'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              最新回帖
            </button>
            <button
              type="button"
              onClick={() => onChangeSort('created')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                sortMode === 'created'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              最新发帖
            </button>
          </div>

          <button
            type="button"
            onClick={() => (showComposer ? setShowComposer(false) : handleOpenComposer())}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs cursor-pointer"
          >
            <PenSquare className="w-4 h-4" />
            {showComposer ? '收起发帖' : '发新帖'}
          </button>
        </div>
      </div>

      {/* Topic Tag Filter */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar mb-4">
        {FORUM_TAGS.map(t => {
          const active = tagFilter === t;
          return (
            <button
              key={t}
              type="button"
              onClick={() => setTagFilter(t)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 transition-colors cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              {t}
            </button>
          );
        })}
      </div>

      {/* New Post Composer */}
      {showComposer && (
        <form
          onSubmit={handleCreatePost}
          className="bg-white rounded-3xl border border-indigo-200 shadow-md p-4 sm:p-5 mb-5 space-y-3.5"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800">
              发布新帖 · {currentUser?.class_name} {currentUser?.name}
            </span>
            <button
              type="button"
              onClick={() => setShowComposer(false)}
              className="text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {POST_TAGS.map(t => (
              <button
                key={t}
                type="button"
                onClick={() => setPostTag(t)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                  postTag === t
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-slate-50 text-slate-600 border-slate-200'
                }`}
              >
                #{t}
              </button>
            ))}
          </div>

          <input
            type="text"
            maxLength={80}
            value={postTitle}
            onChange={e => setPostTitle(e.target.value)}
            placeholder="输入标题（如：周五晚求个重策德式搭子 / 昨晚阿瓦隆神局复盘！）"
            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />

          <textarea
            rows={4}
            maxLength={3000}
            value={postContent}
            onChange={e => setPostContent(e.target.value)}
            placeholder="写下你想交流的内容..."
            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-y"
          />

          {postImageB64 && (
            <div className="relative inline-block">
              <img src={postImageB64} alt="预览" className="h-28 rounded-xl object-cover border border-slate-200" />
              <button
                type="button"
                onClick={() => setPostImageB64('')}
                className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-slate-900 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="flex items-center justify-between pt-1">
            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer">
              <ImagePlus className="w-4 h-4 text-indigo-600" />
              添加配图
              <input type="file" accept="image/*" onChange={handleSelectImage} className="hidden" />
            </label>

            <button
              type="submit"
              disabled={submittingPost}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-50"
            >
              {submittingPost ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              发布帖子
            </button>
          </div>
        </form>
      )}

      {/* Posts Feed */}
      {filteredPosts.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200/80 p-8 text-center">
          <p className="text-sm font-bold text-slate-700">交流区还没有帖子</p>
          <p className="text-xs text-slate-500 mt-1">来抢占沙发，发第一帖约局或安利你喜欢的桌游吧！</p>
          <button
            type="button"
            onClick={handleOpenComposer}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            发布第一帖
          </button>
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredPosts.map(post => {
            const replies = post.replies || [];
            const isExpanded = Boolean(expandedPostIds[post.id]);
            const visibleReplies = isExpanded ? replies : replies.slice(-2);
            const canDeletePost = Boolean(adminToken) || (currentUser && currentUser.id === post.author_member_id);
            const isReplyingHere = replyOpenPostId === post.id;

            return (
              <article
                key={post.id}
                className={`bg-white rounded-3xl border p-4 sm:p-5 transition-shadow hover:shadow-xs ${
                  post.is_pinned ? 'border-amber-300 ring-1 ring-amber-100' : 'border-slate-200/90'
                }`}
              >
                {/* Author & Meta Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-full ${getAvatarColor(post.author_name)} text-white text-xs font-bold flex items-center justify-center shrink-0`}
                    >
                      {post.author_name.slice(0, 1)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs sm:text-sm font-bold text-slate-900">{post.author_name}</span>
                        <span className="text-[11px] text-slate-500">{shortenClassName(post.author_class)}</span>
                        {post.author_role && post.author_role !== '普通成员' && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold">
                            {post.author_role}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 flex items-center gap-2 flex-wrap">
                        <span>发布于 {formatForumTime(post.created_at)}</span>
                        {post.reply_count > 0 && (
                          <span className="text-indigo-600 font-medium">
                            · 最新回帖 {post.last_reply_author} ({formatForumTime(post.last_activity_at)})
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Moderation / Delete Actions */}
                  <div className="flex items-center gap-1 shrink-0">
                    {adminToken && (
                      <button
                        type="button"
                        onClick={() => handleTogglePin(post)}
                        title={post.is_pinned ? '取消置顶' : '置顶帖子'}
                        className={`px-2 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                          post.is_pinned ? 'bg-amber-500 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        <Pin className="w-3 h-3" />
                        {post.is_pinned ? '已置顶' : '置顶'}
                      </button>
                    )}
                    {canDeletePost && (
                      <button
                        type="button"
                        onClick={() => handleDeletePost(post)}
                        aria-label="删除帖子"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Title & Content */}
                <div className="mt-3 space-y-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {Boolean(post.is_pinned) && (
                      <span className="px-2 py-0.5 rounded-md bg-amber-500 text-white text-[11px] font-bold">
                        置顶
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                        TAG_STYLES[post.tag] || 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      #{post.tag}
                    </span>
                    <h3 className="text-sm sm:text-base font-extrabold text-slate-900 leading-snug">
                      {post.title}
                    </h3>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                    {post.content}
                  </p>

                  {post.image_url && (
                    <div className="pt-1">
                      <img
                        src={post.image_url}
                        alt={post.title}
                        onClick={() => setLightboxImg(post.image_url)}
                        className="max-h-64 rounded-2xl object-cover border border-slate-200 cursor-zoom-in"
                      />
                    </div>
                  )}
                </div>

                {/* Action Bar */}
                <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-3 text-slate-500">
                    <span className="inline-flex items-center gap-1 font-semibold">
                      <MessageSquare className="w-3.5 h-3.5" />
                      {replies.length} 条回帖
                    </span>
                    {replies.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setExpandedPostIds(prev => ({ ...prev, [post.id]: !isExpanded }))}
                        className="inline-flex items-center gap-0.5 text-indigo-600 font-bold cursor-pointer"
                      >
                        {isExpanded ? (
                          <>
                            收起部分回帖 <ChevronUp className="w-3.5 h-3.5" />
                          </>
                        ) : (
                          <>
                            展开全部 {replies.length} 条回帖 <ChevronDown className="w-3.5 h-3.5" />
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      isReplyingHere && !replyToName
                        ? setReplyOpenPostId(null)
                        : handleStartReply(post.id, '')
                    }
                    className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 font-bold cursor-pointer"
                  >
                    回帖交流
                  </button>
                </div>

                {/* Replies List */}
                {visibleReplies.length > 0 && (
                  <div className="mt-3 bg-slate-50 rounded-2xl p-3 space-y-2.5 border border-slate-100">
                    {!isExpanded && replies.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setExpandedPostIds(prev => ({ ...prev, [post.id]: true }))}
                        className="text-[11px] font-bold text-indigo-600 hover:underline cursor-pointer"
                      >
                        查看更早的 {replies.length - 2} 条回复...
                      </button>
                    )}
                    {visibleReplies.map(r => {
                      const canDelReply = Boolean(adminToken) || (currentUser && currentUser.id === r.author_member_id);
                      return (
                        <div key={r.id} className="text-xs leading-relaxed flex items-start justify-between gap-2 group">
                          <div className="min-w-0 flex-1">
                            <span className="font-bold text-slate-900">{r.author_name}</span>
                            <span className="text-[10px] text-slate-400 ml-1">({shortenClassName(r.author_class)})</span>
                            {r.reply_to_name && (
                              <span className="text-slate-500 mx-1">
                                回复 <b className="text-indigo-700">@{r.reply_to_name}</b>
                              </span>
                            )}
                            <span className="text-slate-700">：{r.content}</span>
                            <span className="text-[10px] text-slate-400 ml-2">{formatForumTime(r.created_at)}</span>
                            <button
                              type="button"
                              onClick={() => handleStartReply(post.id, r.author_name)}
                              className="ml-2 text-[11px] font-semibold text-indigo-600 hover:underline cursor-pointer"
                            >
                              回复
                            </button>
                          </div>
                          {canDelReply && (
                            <button
                              type="button"
                              onClick={() => handleDeleteReply(r)}
                              aria-label="删除回复"
                              className="text-slate-400 hover:text-rose-600 shrink-0 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Inline Reply Input */}
                {isReplyingHere && (
                  <div className="mt-3 flex items-center gap-2">
                    <input
                      type="text"
                      autoFocus
                      maxLength={1500}
                      value={replyText}
                      onChange={e => setReplyText(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleSubmitReply(post.id);
                        }
                      }}
                      placeholder={replyToName ? `回复 @${replyToName}...` : '写下你的回复...'}
                      className="flex-1 px-3.5 py-2 bg-white border border-indigo-300 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    {replyToName && (
                      <button
                        type="button"
                        onClick={() => setReplyToName('')}
                        className="text-[11px] text-slate-400 hover:text-slate-600 shrink-0 cursor-pointer"
                      >
                        取消@
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={submittingReply || !replyText.trim()}
                      onClick={() => handleSubmitReply(post.id)}
                      className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold shrink-0 cursor-pointer disabled:opacity-40 flex items-center gap-1"
                    >
                      {submittingReply ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                      发送
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Lightbox Modal for Post Image */}
      {lightboxImg && (
        <div
          onClick={() => setLightboxImg('')}
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4 cursor-zoom-out"
        >
          <img src={lightboxImg} alt="大图预览" className="max-w-full max-h-[90vh] rounded-2xl object-contain" />
        </div>
      )}
    </section>
  );
}
