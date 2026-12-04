import { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Analytics } from '@vercel/analytics/react';
import { 
  FileCode, 
  Send, 
  CheckCircle2, 
  AlertCircle, 
  Clock, 
  User, 
  MessageSquare, 
  UploadCloud,
  FileText,
  Activity,
  Copy,
  Check,
  Fingerprint,
  Hash
} from 'lucide-react';

interface ReportData {
  estado: string;
  fecha: string;
  nombre: string;
  mensaje: string;
  // New CFDI fields
  rfc?: string;
  serie?: string;
  folio?: string;
  uuid?: string;
  fechaEmision?: string;
}

export default function App() {
  const [loadedXmlString, setLoadedXmlString] = useState("");
  const [fileName, setFileName] = useState("");
  const [status, setStatus] = useState<'idle' | 'ready' | 'sending' | 'success' | 'error'>('idle');
  const [statusMessage, setStatusMessage] = useState("");
  const [responseRaw, setResponseRaw] = useState("");
  const [report, setReport] = useState<ReportData | null>(null);
  const [xmlMetadata, setXmlMetadata] = useState<{rfc:string, serie:string, folio:string, fechaEmision:string, uuid:string} | null>(null);
  const [copied, setCopied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (event) => {
      const xmlContent = event.target?.result as string;
      setLoadedXmlString(xmlContent);

      // Extract metadata from the uploaded XML
      try {
        const parser = new DOMParser();
        const xmlDoc = parser.parseFromString(xmlContent, "text/xml");
        
        const comprobante = xmlDoc.getElementsByTagName("cfdi:Comprobante")[0] || xmlDoc.getElementsByTagName("Comprobante")[0];
        const emisor = xmlDoc.getElementsByTagName("cfdi:Emisor")[0] || xmlDoc.getElementsByTagName("Emisor")[0];
        const timbre = xmlDoc.getElementsByTagName("tfd:TimbreFiscalDigital")[0] || xmlDoc.getElementsByTagName("TimbreFiscalDigital")[0];

        const rfc = emisor?.getAttribute("Rfc") || "";
        const serie = comprobante?.getAttribute("Serie") || "";
        const folio = comprobante?.getAttribute("Folio") || "";
        const fechaEmision = comprobante?.getAttribute("Fecha") || "";
        const uuid = timbre?.getAttribute("UUID") || "";

        // We prepare the report object partially or store it separately. 
        // For simplicity, we'll keep it in a temporary "pre-report" or just update a part of state.
        // But the user wants it in the "REPORTE DE ENVÍO CFD" which appears after sending.
        // So I'll store the metadata in a separate state to merge it later.
        setXmlMetadata({ rfc, serie, folio, fechaEmision, uuid });
      } catch (err) {
        console.error("Error parsing input XML metadata", err);
      }

      setStatus('ready');
      setStatusMessage("Archivo cargado y listo para enviar");
    };
    reader.readAsText(file);
  };

  const handleSend = async () => {
    if (!loadedXmlString) return;

    const url = "https://enviodocumentos.soriana.com/RecibeCfd/wseDocRecibo.asmx";
    
    const escapedXml = loadedXmlString
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

    const soapEnvelope = `<?xml version="1.0" encoding="utf-8"?>
<soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">
  <soap12:Body>
    <RecibeCFD xmlns="http://www.sci-grupo.com.mx/">
      <XMLCFD>${escapedXml}</XMLCFD>
    </RecibeCFD>
  </soap12:Body>
</soap12:Envelope>`;

    setStatus('sending');
    setStatusMessage("Comunicando con el servidor de Soriana...");

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/soap+xml; charset=utf-8' },
        body: soapEnvelope
      });

      const responseText = await response.text();
      setResponseRaw(responseText);

      if (response.ok) {
        parseAndShowReport(responseText);
        setStatus('success');
        setStatusMessage("Proceso completado exitosamente");
      } else {
        setStatus('error');
        setStatusMessage(`Error del servidor: ${response.status}`);
      }
    } catch (error: any) {
      setResponseRaw("Error de conexión: " + error.message);
      setStatus('error');
      setStatusMessage("Error de conexión con el WebService");
    }
  };

  const parseAndShowReport = (xmlString: string) => {
    const parser = new DOMParser();
    const mainDoc = parser.parseFromString(xmlString, "text/xml");
    const resultXmlText = mainDoc.getElementsByTagName("RecibeCFDResult")[0]?.textContent;

    if (resultXmlText) {
      const innerDoc = parser.parseFromString(resultXmlText, "text/xml");

      const statusEl = innerDoc.querySelector('[documentStatus]');
      const estadoValue = statusEl ? statusEl.getAttribute('documentStatus') : "No encontrado";

      const nombreEl = innerDoc.querySelector('Seller nameAndAddress name');
      const nombreValue = nombreEl ? nombreEl.textContent : "No encontrado";

      const fecha = innerDoc.getElementsByTagName("deliveryDatePresent")[0]?.textContent || "N/A";
      const mensaje = innerDoc.getElementsByTagName("text")[0]?.textContent || "N/A";

      setReport({
        estado: estadoValue || "N/A",
        fecha,
        nombre: nombreValue || "N/A",
        mensaje,
        // Merge extracted metadata
        rfc: xmlMetadata?.rfc,
        serie: xmlMetadata?.serie,
        folio: xmlMetadata?.folio,
        uuid: xmlMetadata?.uuid,
        fechaEmision: xmlMetadata?.fechaEmision
      });
    }
  };

  const copyReportToClipboard = async () => {
    if (!report) return;

    const table = `
REPORTE DE ENVÍO CFDI A SORIANA
=========================================
RFC EMISOR:      ${report.rfc || 'N/A'}
EMISOR:          ${report.nombre}
SERIE/FOLIO:     ${(report.serie || '') + ' ' + (report.folio || '')}
UUID:            ${report.uuid || 'N/A'}
FECHA EMISIÓN:   ${report.fechaEmision || 'N/A'}
FECHA ENVÍO:     ${report.fecha}
ESTADO:          ${report.estado}
MENSAJE:         ${report.mensaje}
=========================================`.trim();

    try {
      await navigator.clipboard.writeText(table);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy: ', err);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] p-4 md:p-8 font-sans text-slate-900 overflow-x-hidden">
      <div className="max-w-4xl mx-auto space-y-6">
        
        {/* Header */}
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-6 mb-8">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 italic">
              Servicio de Envío Soriana
            </h1>
          </div>
          <div className="flex items-center gap-4 bg-white p-3 rounded-xl border border-slate-200 shadow-sm">
            <div className={`w-3 h-3 rounded-full ${status === 'sending' ? 'bg-orange-500 animate-pulse' : status === 'success' ? 'bg-green-500' : status === 'error' ? 'bg-red-500' : 'bg-slate-300'}`} />
            <span className="text-sm font-medium text-slate-600">
              {status === 'idle' ? 'Listo para operar' : statusMessage}
            </span>
          </div>
        </header>

        <main className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Left Panel: Actions */}
          <section className="lg:col-span-12 xl:col-span-5 space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400 mb-6 flex items-center gap-2">
                <FileCode className="w-4 h-4" /> 01. Configuración
              </h2>
              
              <div className="space-y-6">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-3">Cargar Documento XML</label>
                  <div 
                    onClick={() => fileInputRef.current?.click()}
                    className={`
                      relative group cursor-pointer border-2 border-dashed rounded-xl p-8 
                      transition-all duration-200 flex flex-col items-center justify-center gap-3
                      ${status === 'ready' || status === 'success' 
                        ? 'border-green-200 bg-green-50/30' 
                        : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'}
                    `}
                  >
                    <UploadCloud className={`w-8 h-8 ${status === 'ready' ? 'text-green-500' : 'text-slate-400 group-hover:text-slate-500'}`} />
                    <div className="text-center">
                      <p className="text-sm font-semibold text-slate-900">
                        {fileName ? fileName : 'Seleccionar archivo XML'}
                      </p>
                      <p className="text-xs text-slate-400 mt-1">Arrastre o haga clic para subir</p>
                    </div>
                    <input 
                      type="file" 
                      ref={fileInputRef}
                      onChange={handleFileChange}
                      accept=".xml" 
                      className="hidden" 
                    />
                  </div>
                </div>

                <motion.button
                  whileHover={{ scale: status === 'ready' ? 1.01 : 1 }}
                  whileTap={{ scale: status === 'ready' ? 0.98 : 1 }}
                  onClick={handleSend}
                  disabled={status !== 'ready' && status !== 'sending'}
                  className={`
                    w-full py-4 rounded-xl font-bold flex items-center justify-center gap-3 
                    transition-all duration-300 shadow-lg shadow-blue-500/10
                    ${status === 'ready' 
                      ? 'bg-slate-900 text-white hover:bg-black' 
                      : status === 'sending'
                        ? 'bg-slate-800 text-white cursor-wait'
                        : 'bg-slate-100 text-slate-400 cursor-not-allowed'}
                  `}
                >
                  {status === 'sending' ? (
                    <motion.div
                      animate={{ rotate: 360 }}
                      transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
                    >
                      <Activity className="w-5 h-5" />
                    </motion.div>
                  ) : <Send className="w-5 h-5" />}
                  <span>{status === 'sending' ? 'Enviando...' : 'Enviar a WebService'}</span>
                </motion.button>
              </div>
            </div>

            {/* Status Visualizer */}
            <AnimatePresence mode="wait">
              {status === 'success' && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="bg-green-50 border border-green-100 rounded-xl p-4 flex items-start gap-3"
                >
                  <CheckCircle2 className="w-5 h-5 text-green-600 mt-0.5" />
                  <div>
                    <h3 className="font-bold text-green-900 text-sm">Transmisión Exitosa</h3>
                    <p className="text-xs text-green-700 mt-1">El documento ha sido recibido y procesado por los servidores de Soriana.</p>
                  </div>
                </motion.div>
              )}
              {status === 'error' && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="bg-red-50 border border-red-100 rounded-xl p-4 flex items-start gap-3"
                >
                  <AlertCircle className="w-5 h-5 text-red-600 mt-0.5" />
                  <div>
                    <h3 className="font-bold text-red-900 text-sm">Fallo en la comunicación</h3>
                    <p className="text-xs text-red-700 mt-1">{statusMessage}</p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </section>

          {/* Right Panel: Output & Report */}
          <section className="lg:col-span-12 xl:col-span-7 space-y-6">
            {/* Report Section - HIGHER PRIORITY */}
            <AnimatePresence>
              {report && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="bg-white rounded-2xl border-2 border-slate-900 overflow-hidden shadow-2xl"
                >
                  <div className="bg-slate-900 text-white p-4 font-bold text-sm italic tracking-tight flex items-center justify-between">
                    <span>REPORTE DE ENVÍO CFDI A SORIANA</span>
                    <button 
                      onClick={copyReportToClipboard}
                      className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 px-3 py-1.5 rounded-lg transition-colors text-xs font-sans non-italic"
                    >
                      {copied ? <Check className="w-3 h-3 text-green-400" /> : <Copy className="w-3 h-3" />}
                      {copied ? 'Copiado' : 'Copiar'}
                    </button>
                  </div>
                  
                  <div className="divide-y divide-slate-100">
                    {/* 1. RFC Emisor */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 p-4 items-center gap-2 bg-slate-50/30">
                      <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                        <Fingerprint className="w-3 h-3" /> RFC Emisor
                      </div>
                      <div className="sm:col-span-2 text-sm font-mono font-semibold text-slate-700">
                        {report.rfc || "N/A"}
                      </div>
                    </div>

                    {/* 2. Emisor (Nombre) */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 p-4 items-center gap-2">
                      <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                        <User className="w-3 h-3" /> Emisor
                      </div>
                      <div className="sm:col-span-2 text-sm font-bold text-slate-900">
                        {report.nombre}
                      </div>
                    </div>

                    {/* 3. Serie / Folio */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 p-4 items-center gap-2">
                      <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                        <Hash className="w-3 h-3" /> Serie / Folio
                      </div>
                      <div className="sm:col-span-2 text-sm font-medium text-slate-900">
                        {report.serie || report.folio ? `${report.serie || ''} ${report.folio || ''}`.trim() : "N/A"}
                      </div>
                    </div>

                    {/* 4. UUID */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 p-4 items-center gap-2">
                      <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                        <Activity className="w-3 h-3" /> UUID
                      </div>
                      <div className="sm:col-span-2 text-[10px] font-mono font-medium text-slate-500 break-all bg-slate-50 p-2 rounded border border-slate-100">
                        {report.uuid || "N/A"}
                      </div>
                    </div>

                    {/* 5. Fecha Emisión */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 p-4 items-center gap-2">
                      <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                        <Clock className="w-3 h-3" /> Fecha Emisión
                      </div>
                      <div className="sm:col-span-2 text-sm font-medium text-slate-700 italic">
                        {report.fechaEmision || "N/A"}
                      </div>
                    </div>

                    {/* 6. Fecha de Envío */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 p-4 items-center gap-2">
                      <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                        <Clock className="w-3 h-3" /> Fecha Envío
                      </div>
                      <div className="sm:col-span-2 text-sm font-medium text-slate-900 italic">
                        {report.fecha}
                      </div>
                    </div>

                    {/* 7. Estado */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 p-4 items-center gap-2">
                      <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                        <CheckCircle2 className="w-3 h-3" /> Estado
                      </div>
                      <div className="sm:col-span-2 font-mono text-xs font-bold text-slate-100 bg-slate-900 px-3 py-1.5 rounded-md inline-block w-fit">
                        {report.estado}
                      </div>
                    </div>

                    {/* 8. Mensaje del Servidor */}
                    <div className="p-4 bg-slate-50/50">
                      <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2 mb-3">
                        <MessageSquare className="w-3 h-3" /> Mensaje del Servidor
                      </div>
                      <div className="text-sm font-medium text-slate-600 bg-white border border-slate-200 p-4 rounded-xl shadow-inner italic leading-relaxed">
                        {report.mensaje}
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Raw Response */}
            <div className="bg-slate-900 rounded-2xl p-6 shadow-xl border border-slate-800">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xs font-mono uppercase tracking-widest text-slate-500 flex items-center gap-2">
                  <FileText className="w-3 h-3" /> Raw Server Response
                </h2>
                <div className="flex gap-1.5">
                  <div className="w-2.5 h-2.5 rounded-full bg-slate-700" />
                  <div className="w-2.5 h-2.5 rounded-full bg-slate-700" />
                  <div className="w-2.5 h-2.5 rounded-full bg-slate-700" />
                </div>
              </div>
              <pre className="font-mono text-[10px] sm:text-xs text-slate-300 leading-relaxed overflow-y-auto whitespace-pre-wrap break-all max-h-[450px] scrollbar-thin scrollbar-thumb-slate-700 scrollbar-track-transparent">
                {responseRaw || 'Esperando inicio de transmisión...'}
              </pre>
            </div>
          </section>
        </main>


      </div>
      <Analytics />
    </div>
  );
}

