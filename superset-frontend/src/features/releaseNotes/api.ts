import { SupersetClient } from '@superset-ui/core';

export type ReleaseNote = {
  id: number;
  release_date: string;
  content: string;
  v_major: number;
  v_minor: number;
  v_patch: number;
  v_suffix: string;
};

export type ReleaseNoteCard = Omit<ReleaseNote, 'content'>;

export type ReleaseNotePayload = Omit<ReleaseNote, 'id'>;

export function fetchReleaseNotes() {
  return SupersetClient.get({
    endpoint: '/api/v1/release_notes/',
  });
}

export function fetchReleaseNote(id: number) {
  return SupersetClient.get({
    endpoint: `/api/v1/release_notes/${id}`,
  });
}

export function createReleaseNote(payload: ReleaseNotePayload) {
  return SupersetClient.post({
    endpoint: '/api/v1/release_notes/',
    body: JSON.stringify(payload),
    headers: { 'Content-Type': 'application/json' },
  });
}

export function updateReleaseNote(
  id: number,
  payload: Partial<ReleaseNotePayload>,
) {
  return SupersetClient.request({
    endpoint: `/api/v1/release_notes/${id}`,
    method: 'PATCH',
    body: JSON.stringify(payload),
    headers: { 'Content-Type': 'application/json' },
  });
}

export function deleteReleaseNote(id: number) {
  return SupersetClient.delete({
    endpoint: `/api/v1/release_notes/${id}`,
    parseMethod: null,
  });
}

export function fetchReleaseVersion() {
  return SupersetClient.get({
    method: 'GET',
    endpoint: '/api/v1/release_notes/last_release_version',
  });
}
