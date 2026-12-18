import type { TEditorEnvelope } from '@documenso/lib/types/envelope-editor';
import { getDataContentIds } from '@documenso/lib/utils/envelope-content';
import { getDataContentImageUrl } from '@documenso/lib/utils/envelope-download';
import { trpc } from '@documenso/trpc/react';
import { useRef } from 'react';
import type { TLocalContent } from './use-editor-contents';

export const useContentPersistence = (getEnvelope: () => TEditorEnvelope) => {
  const { mutateAsync: setContents } = trpc.envelope.content.set.useMutation();
  const { mutateAsync: upload } = trpc.envelope.content.uploadImage.useMutation();
  const files = useRef(new Map<string, File>());
  const uploads = useRef(new Map<string, string>());
  const attached = () =>
    getEnvelope().contents.map((item) => ({
      dataContentId: uploads.current.get(item.id) ?? item.dataContentId,
    }));

  const remember = async (dataContentId: string) => {
    if (files.current.has(dataContentId)) {
      return;
    }
    const url = getDataContentImageUrl({ envelopeId: getEnvelope().id, dataContentId, token: undefined });
    const response = await fetch(url).catch(() => null);
    if (!response?.ok) {
      return;
    }
    const blob = await response.blob();
    files.current.set(dataContentId, new File([blob], `image.${blob.type.split('/')[1]}`, { type: blob.type }));
  };

  const uploadImage = async (envelopeContentId: string, file: File) => {
    const envelope = getEnvelope();
    const previous =
      uploads.current.get(envelopeContentId) ??
      envelope.contents.find((c) => c.id === envelopeContentId)?.dataContentId;
    if (previous) {
      await remember(previous);
    }
    const formData = new FormData();
    formData.append('payload', JSON.stringify({ envelopeId: envelope.id, envelopeContentId }));
    formData.append('file', file);
    const { dataContent } = await upload(formData);
    uploads.current.set(envelopeContentId, dataContent.id);
    files.current.set(dataContent.id, file);
    return dataContent;
  };

  const save = async (items: TLocalContent[]) => {
    const envelopeId = getEnvelope().id;
    const current = new Set(getDataContentIds(attached()));
    const next = new Set(getDataContentIds(items));
    await Promise.all([...current].filter((id) => !next.has(id)).map(remember));
    const restore = new Map<string, File>();
    const contents = items.map(({ id, formId, envelopeItemId, contentMeta, dataContentId }) => {
      const file = dataContentId && !current.has(dataContentId) && files.current.get(dataContentId);
      if (file && dataContentId) {
        restore.set(formId, file);
      }
      return { id, formId, envelopeItemId, contentMeta, dataContentId: file ? null : dataContentId };
    });
    const { data } = await setContents({ envelopeId, contents });
    uploads.current.clear();
    for (const item of data) {
      const file = item.formId && restore.get(item.formId);
      if (file) {
        const image = await uploadImage(item.id, file);
        item.dataContentId = image.id;
      }
    }
    return data;
  };

  return { save, uploadImage };
};
