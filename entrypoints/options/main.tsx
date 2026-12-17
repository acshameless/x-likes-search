import React, { useEffect } from 'react';
import ReactDOM from 'react-dom/client';
import '@/styles/globals.css';
import { SettingsView } from '@/features/settings/SettingsView';
import { useAppStore } from '@/stores/useAppStore';

const OptionsApp: React.FC = () => {
  const { refreshAll, toast } = useAppStore();

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  return (
    <div className="mx-auto max-w-2xl p-6">
      <h1 className="mb-4 text-lg font-bold">X Likes Search 设置</h1>
      <SettingsView />
      {toast && (
        <div className="fixed bottom-4 right-4 rounded-xl bg-slate-900 px-4 py-2 text-xs text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
};

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <OptionsApp />
  </React.StrictMode>
);
