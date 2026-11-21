/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */
import React, { FC, useEffect } from 'react';
import Button, { OnClickHandler } from 'src/components/Button';
import { addAlpha, styled, t } from '@superset-ui/core';
import { theme } from 'src/preamble';
import { CancelConfirmationAlert } from './CancelConfirmationAlert';

// Above `.ant-modal-close` (z-index 10) and the constructor's own floating
// panels (e.g. the product filter panel at z-index 1000), but inside the
// modal's own stacking context (`.ant-modal-wrap`, z-index 1000).
const BACKDROP_Z_INDEX = 1001;

// `.ant-modal-content` is the only positioned ancestor here, so `inset: 0`
// covers the whole modal — header, body and footer — whatever part of the
// footer this ends up rendered in.
const AlertBackdrop = styled.div`
  position: absolute;
  inset: 0;
  z-index: ${BACKDROP_Z_INDEX};
  background-color: ${({ theme }) =>
    addAlpha(theme.colors.grayscale.dark1, 0.4)};
`;

const AlertContainer = styled.div`
  position: relative;
  z-index: ${BACKDROP_Z_INDEX + 1};
  flex: 1;
`;

type FooterProps = {
  onCancel: OnClickHandler;
  handleSave: OnClickHandler;
  onConfirmCancel: OnClickHandler;
  onDismiss: () => void;
  saveAlertVisible: boolean;
  canSave?: boolean;
  applyTitle?: string;
  previewAvailable?: boolean;
  onPreview?: OnClickHandler;
  // Dim the whole modal around the unsaved-changes alert, and let a click on
  // the dimmed area or Esc dismiss it (same as 'Keep editing').
  dimBackground?: boolean;
  disabled?: boolean;
};

const Footer: FC<FooterProps> = ({
  canSave = true,
  onCancel,
  handleSave,
  onDismiss,
  onConfirmCancel,
  saveAlertVisible,
  applyTitle = 'Save',
  previewAvailable = false,
  onPreview,
  dimBackground = false,
  disabled = false,
}) => {
  const dismissOnEsc = saveAlertVisible && dimBackground;

  useEffect(() => {
    if (!dismissOnEsc) {
      return undefined;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') {
        return;
      }
      event.stopPropagation();
      onDismiss();
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [dismissOnEsc, onDismiss]);

  if (saveAlertVisible) {
    const alert = (
      <CancelConfirmationAlert
        key="cancel-confirm"
        title={t('There are unsaved changes.')}
        onConfirm={onConfirmCancel}
        onDismiss={onDismiss}
      >
        {t('Are you sure you want to cancel?')}
      </CancelConfirmationAlert>
    );

    if (!dimBackground) {
      return alert;
    }

    return (
      <>
        <AlertBackdrop
          key="cancel-confirm-backdrop"
          role="presentation"
          data-test="cancel-confirm-backdrop"
          onClick={onDismiss}
        />
        <AlertContainer key="cancel-confirm-container">{alert}</AlertContainer>
      </>
    );
  }

  return (
    <>
      {previewAvailable && (
        <Button
          style={{ marginRight: theme.gridUnit * 10 }}
          key="preview"
          buttonStyle="secondary"
          disabled={disabled}
          onClick={onPreview}
        >
          {t('Preview')}
        </Button>
      )}
      <Button
        key="cancel"
        buttonStyle="secondary"
        disabled={disabled}
        data-test="native-filter-modal-cancel-button"
        onClick={onCancel}
      >
        {t('Cancel')}
      </Button>
      <Button
        disabled={disabled || !canSave}
        key="submit"
        buttonStyle="primary"
        onClick={handleSave}
        data-test="native-filter-modal-save-button"
      >
        {t(applyTitle)}
      </Button>
    </>
  );
};

export default Footer;
