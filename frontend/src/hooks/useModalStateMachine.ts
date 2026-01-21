import { useState, useCallback } from 'react';

/**
 * Modal State Machine Hook
 *
 * Provides deterministic modal sequencing without timing dependencies.
 * Eliminates React Native modal stacking issues by ensuring only one modal
 * is active at a time and proper state transitions via lifecycle callbacks.
 */

export type ModalState = 'none' | 'episodes' | 'unlock' | 'success' | 'buyCoins';

export interface ModalTransition {
  from: ModalState;
  to: ModalState;
  data?: any;
}

export const useModalStateMachine = () => {
  const [activeModal, setActiveModal] = useState<ModalState>('none');
  const [pendingModal, setPendingModal] = useState<ModalState | null>(null);
  const [modalData, setModalData] = useState<any>(null);
  const [pendingData, setPendingData] = useState<any>(null);

  /**
   * Request to show a modal. If another modal is active, queues the request.
   */
  const showModal = useCallback(
    (modal: ModalState, data?: any) => {
      if (activeModal !== 'none') {
        // Queue the transition: close current, then open requested
        setPendingModal(modal);
        setPendingData(data);
        setActiveModal('none'); // This will trigger onModalHide of current modal
      } else {
        // Open immediately
        setActiveModal(modal);
        setModalData(data);
      }
    },
    [activeModal]
  );

  /**
   * Close the currently active modal
   */
  const closeModal = useCallback(() => {
    setActiveModal('none');
    setModalData(null);
  }, []);

  /**
   * Handle modal close completion. Processes any pending modal transitions.
   * This should be called from the onModalHide callback of modals.
   */
  const handleModalClosed = useCallback(() => {
    if (pendingModal) {
      // Process queued modal transition
      setActiveModal(pendingModal);
      setModalData(pendingData);
      setPendingModal(null);
      setPendingData(null);
    } else {
      // Ensure data is cleared when no pending modal
      setModalData(null);
    }
  }, [pendingModal, pendingData]);

  /**
   * Get props for a specific modal component
   */
  const getModalProps = useCallback(
    (modal: ModalState) => ({
      visible: activeModal === modal,
      onModalHide: handleModalClosed,
      data: activeModal === modal ? modalData : null,
    }),
    [activeModal, modalData, handleModalClosed]
  );

  /**
   * Transition directly between modals (for chained flows)
   */
  const transitionToModal = useCallback((nextModal: ModalState, data?: any) => {
    setPendingModal(nextModal);
    setPendingData(data);
    setActiveModal('none');
  }, []);

  return {
    activeModal,
    modalData,
    isModalOpen: activeModal !== 'none',
    showModal,
    closeModal,
    transitionToModal,
    handleModalClosed,
    getModalProps,

    // Convenience getters for specific modals
    isEpisodesOpen: activeModal === 'episodes',
    isUnlockOpen: activeModal === 'unlock',
    isSuccessOpen: activeModal === 'success',
    isBuyCoinsOpen: activeModal === 'buyCoins',
  };
};

/**
 * Helper function to create modal transition flows
 */
export const createModalFlow = (transitions: ModalTransition[]) => {
  return {
    transitions,
    getNextModal: (currentModal: ModalState) => {
      const transition = transitions.find((t) => t.from === currentModal);
      return transition?.to || 'none';
    },
  };
};
