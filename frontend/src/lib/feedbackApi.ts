import { useQuery } from '@tanstack/react-query'
import api from './api'
import { queryClient } from './queryClient'
import { useAuthStore } from '../store/authStore'
import type {
  AdminFeedback,
  CollaborationStory,
  FeedbackAnswers,
  FeedbackOpportunity,
  FeedbackSubmission,
  PartnerCandidate,
  StoryStatus,
} from '../types/feedback.types'

export const feedbackKeys = {
  all: ['feedback'] as const,
  mine: ['feedback', 'mine'] as const,
  admin: (params: object) => ['feedback', 'admin', params] as const,
  stories: ['feedback', 'stories'] as const,
}

const invalidateFeedback = () => { void queryClient.invalidateQueries({ queryKey: feedbackKeys.all }) }

export async function fetchMyFeedback(signal?: AbortSignal) {
  const { data } = await api.get<{ success: boolean; data: FeedbackOpportunity[] }>('/feedback/mine', { signal })
  return data.data
}

/**
 * The Partner Found posts the signed-in user may give feedback on, keyed by post id. Admins
 * take part in no collaboration, so they never ask.
 */
export function useMyFeedback() {
  const user = useAuthStore(s => s.user)
  const enabled = Boolean(user) && user?.role !== 'admin'
  const query = useQuery({ queryKey: feedbackKeys.mine, queryFn: ({ signal }) => fetchMyFeedback(signal), enabled })
  const byPost = new Map((query.data ?? []).map(item => [item.postId, item]))
  return { ...query, byPost }
}

export async function submitFeedback(postId: string, answers: FeedbackSubmission) {
  const { data } = await api.put<{ success: boolean; data: FeedbackAnswers }>(`/feedback/posts/${postId}`, answers)
  invalidateFeedback()
  return data.data
}

export async function skipFeedback(postId: string) {
  const { data } = await api.post<{ success: boolean; data: FeedbackAnswers }>(`/feedback/posts/${postId}/skip`)
  invalidateFeedback()
  return data.data
}

export async function fetchPartnerCandidates(postId: string, signal?: AbortSignal) {
  const { data } = await api.get<{ success: boolean; data: PartnerCandidate[] }>(`/posts/${postId}/partner-candidates`, { signal })
  return data.data
}

export async function fetchAdminFeedback(params: { page: number; limit: number }, signal?: AbortSignal) {
  const { data } = await api.get<{ success: boolean; data: { feedback: AdminFeedback[]; total: number; page: number; limit: number; pages: number } }>(
    '/feedback', { params, signal },
  )
  return data.data
}

export async function setStoryStatus(id: string, storyStatus: StoryStatus) {
  await api.patch(`/feedback/${id}/story`, { storyStatus })
  invalidateFeedback()
}

export async function fetchStories(signal?: AbortSignal) {
  const { data } = await api.get<{ success: boolean; data: CollaborationStory[] }>('/feedback/stories', { signal })
  return data.data
}
