// The PDF library is large (about 135 KB compressed). It is downloaded the first time someone makes a PDF, not with every dashboard.
export async function loadPdf() {
    const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
    return { jsPDF, autoTable };
}
