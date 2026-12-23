import { useState, useEffect, useMemo, useCallback, memo } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useT } from '../../i18n/LanguageContext';
import { PERM_OF, canViewModule, isSectionHidden } from '../../config/access';
import useStageCounts from '../../hooks/useStageCounts';
import { prefetchRoute } from '../../utils/prefetch';
import Icon, { IconLabel, plainIconLabel } from '../common/Icon';

const SECTION_S = {
  Workspace: { en: 'Workspace', hi: 'वर्कस्पेस', hinglish: 'Workspace', gu: 'વર્કસ્પેસ', mr: 'वर्कस्पेस', mwr: 'वर्कस्पेस' },
  'Designers & Production': { en: 'Designers & Production', hi: 'डिज़ाइन और प्रोडक्शन', hinglish: 'Design & Production', gu: 'ડિઝાઇન અને પ્રોડક્શન', mr: 'डिझाइन व प्रोडक्शन', mwr: 'डिज़ाइन अर प्रोडक्शन' },
  'Sales & Leads': { en: 'Sales & Leads', hi: 'सेल्स और लीड्स', hinglish: 'Sales & Leads', gu: 'સેલ્સ અને લીડ્સ', mr: 'सेल्स व लीड्स', mwr: 'सेल्स अर लीड्स' },
  Accounting: { en: 'Accounting', hi: 'अकाउंटिंग', hinglish: 'Accounting', gu: 'એકાઉન્ટિંગ', mr: 'अकाउंटिंग', mwr: 'अकाउंटिंग' },
  HR: { en: 'HR', hi: 'एचआर', hinglish: 'HR', gu: 'એચઆર', mr: 'एचआर', mwr: 'एचआर' },
  Customer: { en: 'Customer', hi: 'ग्राहक', hinglish: 'Customer', gu: 'ગ્રાહક', mr: 'ग्राहक', mwr: 'ग्राहक' },
  'Admin / Settings': { en: 'Admin / Settings', hi: 'एडमिन / सेटिंग्स', hinglish: 'Admin / Settings', gu: 'એડમિન / સેટિંગ્સ', mr: 'अॅडमिन / सेटिंग्ज', mwr: 'एडमिन / सेटिंग्स' },
  'Sign out': { en: 'Sign out', hi: 'साइन आउट', hinglish: 'Sign out', gu: 'સાઇન આઉટ', mr: 'साइन आउट', mwr: 'साइन आउट' },

  // Navigation item labels — keyed by the exact English label string (emoji included).
  '🏠 Dashboard':          { en: '🏠 Dashboard',          hi: '🏠 डैशबोर्ड',           hinglish: '🏠 Dashboard',          gu: '🏠 ડેશબોર્ડ',            mr: '🏠 डॅशबोर्ड',            mwr: '🏠 डैशबोर्ड' },
  '📋 Job Cards':          { en: '📋 Job Cards',          hi: '📋 जॉब कार्ड',          hinglish: '📋 Job Cards',          gu: '📋 જોબ કાર્ડ',          mr: '📋 जॉब कार्ड',          mwr: '📋 जॉब कार्ड' },
  '✅ Completed':          { en: '✅ Completed',          hi: '✅ पूर्ण',              hinglish: '✅ Completed',          gu: '✅ પૂર્ણ',              mr: '✅ पूर्ण',              mwr: '✅ पूरो' },
  '⏸ Hold Jobs':          { en: '⏸ Hold Jobs',          hi: '⏸ होल्ड जॉब',          hinglish: '⏸ Hold Jobs',          gu: '⏸ હોલ્ડ જોબ',          mr: '⏸ होल्ड जॉब',          mwr: '⏸ होल्ड जॉब' },
  '✅ Tasks':              { en: '✅ Tasks',              hi: '✅ काम',               hinglish: '✅ Tasks',              gu: '✅ કાર્યો',             mr: '✅ कामे',               mwr: '✅ काम' },
  '💬 Chat':               { en: '💬 Chat',               hi: '💬 चैट',                hinglish: '💬 Chat',               gu: '💬 ચેટ',                mr: '💬 चॅट',                mwr: '💬 चैट' },
  '📊 Analytics':          { en: '📊 Analytics',          hi: '📊 एनालिटिक्स',         hinglish: '📊 Analytics',          gu: '📊 એનાલિટિક્સ',          mr: '📊 अॅनालिटिक्स',         mwr: '📊 एनालिटिक्स' },
  '🎨 Designers':          { en: '🎨 Designers',          hi: '🎨 डिज़ाइनर',           hinglish: '🎨 Designers',          gu: '🎨 ડિઝાઇનર',            mr: '🎨 डिझाइनर',            mwr: '🎨 डिज़ाइनर' },
  '🖌  My Designer Panel':  { en: '🖌  My Designer Panel',  hi: '🖌  मेरा डिज़ाइनर पैनल',  hinglish: '🖌  My Designer Panel',  gu: '🖌  મારું ડિઝાઇનર પેનલ',  mr: '🖌  माझे डिझाइनर पॅनल',   mwr: '🖌  म्हारो डिज़ाइनर पैनल' },
  '👀 Designers View':     { en: '👀 Designers View',     hi: '👀 डिज़ाइनर व्यू',        hinglish: '👀 Designers View',     gu: '👀 ડિઝાઇનર વ્યૂ',         mr: '👀 डिझाइनर व्ह्यू',        mwr: '👀 डिज़ाइनर व्यू' },
  '🛠  Job Setter':         { en: '🛠  Job Setter',         hi: '🛠  जॉब सेटर',            hinglish: '🛠  Job Setter',         gu: '🛠  જોબ સેટર',            mr: '🛠  जॉब सेटर',            mwr: '🛠  जॉब सेटर' },
  '📥 Assign Production':  { en: '📥 Assign Production',  hi: '📥 प्रोडक्शन सौंपें',     hinglish: '📥 Assign Production',  gu: '📥 પ્રોડક્શન સોંપો',      mr: '📥 प्रोडक्शन नेमा',       mwr: '📥 प्रोडक्शन सौंपो' },
  '🏭 Production':         { en: '🏭 Production',         hi: '🏭 प्रोडक्शन',           hinglish: '🏭 Production',         gu: '🏭 પ્રોડક્શન',           mr: '🏭 प्रोडक्शन',           mwr: '🏭 प्रोडक्शन' },
  '📋 Prod Steps':         { en: '📋 Prod Steps',         hi: '📋 प्रोडक्शन स्टेप्स',    hinglish: '📋 Prod Steps',         gu: '📋 પ્રોડક્શન સ્ટેપ્સ',    mr: '📋 प्रोडक्शन स्टेप्स',    mwr: '📋 प्रोडक्शन स्टेप्स' },
  '🔍 QC':                 { en: '🔍 QC',                 hi: '🔍 QC',                 hinglish: '🔍 QC',                 gu: '🔍 QC',                 mr: '🔍 QC',                 mwr: '🔍 QC' },
  '🚚 Dispatch':           { en: '🚚 Dispatch',           hi: '🚚 डिस्पैच',             hinglish: '🚚 Dispatch',           gu: '🚚 ડિસ્પેચ',             mr: '🚚 डिस्पॅच',             mwr: '🚚 डिस्पैच' },
  '⚙️  Machines':          { en: '⚙️  Machines',          hi: '⚙️  मशीनें',             hinglish: '⚙️  Machines',          gu: '⚙️  મશીનો',              mr: '⚙️  मशीन',               mwr: '⚙️  मशीनां' },
  '🕐 Machine History':    { en: '🕐 Machine History',    hi: '🕐 मशीन हिस्ट्री',        hinglish: '🕐 Machine History',    gu: '🕐 મશીન હિસ્ટ્રી',        mr: '🕐 मशीन हिस्ट्री',        mwr: '🕐 मशीन हिस्ट्री' },
  '📞 Leads CRM':          { en: '📞 Leads CRM',          hi: '📞 लीड्स CRM',           hinglish: '📞 Leads CRM',          gu: '📞 લીડ્સ CRM',           mr: '📞 लीड्स CRM',           mwr: '📞 लीड्स CRM' },
  '💼 Sales Panel':        { en: '💼 Sales Panel',        hi: '💼 सेल्स पैनल',          hinglish: '💼 Sales Panel',        gu: '💼 સેલ્સ પેનલ',          mr: '💼 सेल्स पॅनल',          mwr: '💼 सेल्स पैनल' },
  '👔 Sales Admin':        { en: '👔 Sales Admin',        hi: '👔 सेल्स एडमिन',         hinglish: '👔 Sales Admin',        gu: '👔 સેલ્સ એડમિન',         mr: '👔 सेल्स अॅडमिन',         mwr: '👔 सेल्स एडमिन' },
  '❓ Enquiry':            { en: '❓ Enquiry',            hi: '❓ पूछताछ',              hinglish: '❓ Enquiry',            gu: '❓ પૂછપરછ',              mr: '❓ चौकशी',               mwr: '❓ पूछताछ' },
  '📦 Sample DM':          { en: '📦 Sample DM',          hi: '📦 सैंपल DM',            hinglish: '📦 Sample DM',          gu: '📦 સેમ્પલ DM',           mr: '📦 सॅंपल DM',            mwr: '📦 सैंपल DM' },
  '📑 Bulk Orders':        { en: '📑 Bulk Orders',        hi: '📑 बल्क ऑर्डर',          hinglish: '📑 Bulk Orders',        gu: '📑 બલ્ક ઓર્ડર',          mr: '📑 बल्क ऑर्डर',          mwr: '📑 बल्क ऑर्डर' },
  '🛍  Products':          { en: '🛍  Products',          hi: '🛍  प्रोडक्ट्स',          hinglish: '🛍  Products',          gu: '🛍  પ્રોડક્ટ્સ',          mr: '🛍  प्रोडक्ट्स',          mwr: '🛍  प्रोडक्ट्स' },
  '📦 Stock':              { en: '📦 Stock',              hi: '📦 स्टॉक',               hinglish: '📦 Stock',              gu: '📦 સ્ટોક',               mr: '📦 स्टॉक',               mwr: '📦 स्टॉक' },
  '🏪 Vendors':            { en: '🏪 Vendors',            hi: '🏪 वेंडर',               hinglish: '🏪 Vendors',            gu: '🏪 વેન્ડર',              mr: '🏪 व्हेंडर',             mwr: '🏪 वेंडर' },
  '💰 Dashboard':         { en: '💰 Dashboard',         hi: '💰 डैशबोर्ड',            hinglish: '💰 Dashboard',          gu: '💰 ડેશબોર્ડ',            mr: '💰 डॅशबोर्ड',            mwr: '💰 डैशबोर्ड' },
  '📄 Quotation / Estimate': { en: '📄 Quotation / Estimate', hi: '📄 कोटेशन / अनुमान', hinglish: '📄 Quotation / Estimate', gu: '📄 ક્વોટેશન / અંદાજ', mr: '📄 कोटेशन / अंदाज', mwr: '📄 कोटेशन / अंदाज' },
  '🧾 Sales Invoices':    { en: '🧾 Sales Invoices',    hi: '🧾 सेल्स इनवॉइस',        hinglish: '🧾 Sales Invoices',     gu: '🧾 સેલ્સ ઇન્વોઇસ',        mr: '🧾 सेल्स इनव्हॉइस',       mwr: '🧾 सेल्स इनवॉइस' },
  '📄 Proforma Invoices': { en: '📄 Proforma Invoices', hi: '📄 प्रोफॉर्मा इनवॉइस',    hinglish: '📄 Proforma Invoices',  gu: '📄 પ્રોફોર્મા ઇન્વોઇસ',   mr: '📄 प्रोफॉर्मा इनव्हॉइस',  mwr: '📄 प्रोफॉर्मा इनवॉइस' },
  '🧾 Invoice View':      { en: '🧾 Invoice View',      hi: '🧾 इनवॉइस व्यू',          hinglish: '🧾 Invoice View',       gu: '🧾 ઇન્વોઇસ વ્યૂ',         mr: '🧾 इनव्हॉइस व्ह्यू',      mwr: '🧾 इनवॉइस व्यू' },
  '📦 Items':             { en: '📦 Items',             hi: '📦 आइटम',                hinglish: '📦 Items',             gu: '📦 આઇટમ્સ',              mr: '📦 आयटम',                mwr: '📦 आइटम' },
  '🤝 Parties':           { en: '🤝 Parties',           hi: '🤝 पार्टी',               hinglish: '🤝 Parties',            gu: '🤝 પાર્ટી',              mr: '🤝 पार्टी',              mwr: '🤝 पार्टी' },
  '📊 Reports':           { en: '📊 Reports',           hi: '📊 रिपोर्ट',              hinglish: '📊 Reports',            gu: '📊 રિપોર્ટ',             mr: '📊 रिपोर्ट',             mwr: '📊 रिपोर्ट' },
  '🧮 GST':               { en: '🧮 GST',               hi: '🧮 जीएसटी',               hinglish: '🧮 GST',                gu: '🧮 જીએસટી',              mr: '🧮 जीएसटी',              mwr: '🧮 जीएसटी' },
  '↩️ Sales Return':      { en: '↩️ Sales Return',      hi: '↩️ सेल्स रिटर्न',         hinglish: '↩️ Sales Return',       gu: '↩️ સેલ્સ રિટર્ન',         mr: '↩️ सेल्स रिटर्न',         mwr: '↩️ सेल्स रिटर्न' },
  '📝 Credit Note':       { en: '📝 Credit Note',       hi: '📝 क्रेडिट नोट',           hinglish: '📝 Credit Note',        gu: '📝 ક્રેડિટ નોટ',          mr: '📝 क्रेडिट नोट',          mwr: '📝 क्रेडिट नोट' },
  '📝 Debit Notes':       { en: '📝 Debit Notes',       hi: '📝 डेबिट नोट',           hinglish: '📝 Debit Notes',        gu: '📝 ડેબિટ નોટ',            mr: '📝 डेबिट नोट',            mwr: '📝 डेबिट नोट' },
  '💵 Cash & Bank':       { en: '💵 Cash & Bank',       hi: '💵 कैश / बैंक',           hinglish: '💵 Cash & Bank',        gu: '💵 કેશ / બેંક',           mr: '💵 कॅश / बँक',           mwr: '💵 कैश / बैंक' },
  '🏦 Bank Recon':         { en: '🏦 Bank Recon',         hi: '🏦 बैंक मिलान',           hinglish: '🏦 Bank Recon',         gu: '🏦 બેંક મેળ',            mr: '🏦 बँक मिलाफ',           mwr: '🏦 बैंक मिलान' },
  '🧾 TDS':                { en: '🧾 TDS',                hi: '🧾 टीडीएस',               hinglish: '🧾 TDS',                gu: '🧾 ટીડીએસ',               mr: '🧾 टीडीएस',               mwr: '🧾 टीडीएस' },
  '📦 Inventory':         { en: '📦 Inventory',         hi: '📦 इन्वेंटरी',            hinglish: '📦 Inventory',          gu: '📦 ઇન્વેન્ટરી',          mr: '📦 इन्व्हेंटरी',         mwr: '📦 इन्वेंटरी' },
  '📝 Journal':           { en: '📝 Journal',           hi: '📝 जर्नल',                hinglish: '📝 Journal',            gu: '📝 જર્નલ',               mr: '📝 जर्नल',               mwr: '📝 जर्नल' },
  '📓 Day Book':          { en: '📓 Day Book',          hi: '📓 दिन-बही',              hinglish: '📓 Day Book',           gu: '📓 ડે બુક',              mr: '📓 डे बुक',              mwr: '📓 दिन-बही' },
  '📈 Profitability':     { en: '📈 Profitability',     hi: '📈 लाभप्रदता',            hinglish: '📈 Profitability',      gu: '📈 નફાકારકતા',           mr: '📈 नफा',                 mwr: '📈 लाभ' },
  '🗓️ Year-End Close':    { en: '🗓️ Year-End Close',    hi: '🗓️ वर्ष-अंत क्लोजिंग',    hinglish: '🗓️ Year-End Close',     gu: '🗓️ વર્ષ-અંત ક્લોઝિંગ',    mr: '🗓️ वर्ष-अखेर क्लोजिंग',   mwr: '🗓️ बरस-अंत क्लोजिंग' },
  '🏭 Job Profitability': { en: '🏭 Job Profitability', hi: '🏭 जॉब लाभप्रदता',         hinglish: '🏭 Job Profitability',  gu: '🏭 જોબ નફાકારકતા',        mr: '🏭 जॉब नफा',              mwr: '🏭 जॉब लाभ' },
  '💰 Accounting':         { en: '💰 Accounting',         hi: '💰 अकाउंटिंग',           hinglish: '💰 Accounting',         gu: '💰 એકાઉન્ટિંગ',          mr: '💰 अकाउंटिंग',           mwr: '💰 अकाउंटिंग' },
  '🧾 Invoice':            { en: '🧾 Invoice',            hi: '🧾 इनवॉइस',              hinglish: '🧾 Invoice',            gu: '🧾 ઇન્વોઇસ',             mr: '🧾 इनव्हॉइस',            mwr: '🧾 इनवॉइस' },
  '🧾 Expenses':           { en: '🧾 Expenses',           hi: '🧾 खर्च',                hinglish: '🧾 Expenses',           gu: '🧾 ખર્ચ',                mr: '🧾 खर्च',                mwr: '🧾 खर्च' },
  '📦 Purchase Orders':    { en: '📦 Purchase Orders',    hi: '📦 परचेज़ ऑर्डर',         hinglish: '📦 Purchase Orders',    gu: '📦 પરચેઝ ઓર્ડર',         mr: '📦 परचेस ऑर्डर',         mwr: '📦 परचेज़ ऑर्डर' },
  '📦 Purchase Invoices':  { en: '📦 Purchase Invoices',  hi: '📦 खरीद इनवॉइस',           hinglish: '📦 Purchase Invoices',  gu: '📦 ખરીદી ઇન્વોઇસ',        mr: '📦 खरेदी इनव्हॉइस',        mwr: '📦 खरीद इनवॉइस' },
  '📒 Client Ledger':      { en: '📒 Client Ledger',      hi: '📒 क्लाइंट लेजर',         hinglish: '📒 Client Ledger',      gu: '📒 ક્લાયન્ટ લેજર',        mr: '📒 क्लायंट लेजर',         mwr: '📒 क्लाइंट लेजर' },
  '👥 HR Dashboard':       { en: '👥 HR Dashboard',       hi: '👥 HR डैशबोर्ड',          hinglish: '👥 HR Dashboard',       gu: '👥 HR ડેશબોર્ડ',          mr: '👥 HR डॅशबोर्ड',          mwr: '👥 HR डैशबोर्ड' },
  '🧑‍💼 Staff':            { en: '🧑‍💼 Staff',            hi: '🧑‍💼 स्टाफ',             hinglish: '🧑‍💼 Staff',            gu: '🧑‍💼 સ્ટાફ',             mr: '🧑‍💼 कर्मचारी',          mwr: '🧑‍💼 स्टाफ' },
  '🏖  Leaves':            { en: '🏖  Leaves',            hi: '🏖  छुट्टियां',           hinglish: '🏖  Leaves',            gu: '🏖  રજાઓ',               mr: '🏖  रजा',                mwr: '🏖  छुट्टियां' },
  '💵 Payroll':            { en: '💵 Payroll',            hi: '💵 पेरोल',               hinglish: '💵 Payroll',            gu: '💵 પેરોલ',               mr: '💵 पेरोल',               mwr: '💵 पेरोल' },
  '🕒 Team Attendance':    { en: '🕒 Team Attendance',    hi: '🕒 टीम हाज़िरी',          hinglish: '🕒 Team Attendance',    gu: '🕒 ટીમ હાજરી',            mr: '🕒 टीम हजेरी',           mwr: '🕒 टीम हाजरी' },
  '🕒 Attendance':         { en: '🕒 Attendance',         hi: '🕒 हाजिरी',              hinglish: '🕒 Attendance',         gu: '🕒 હાજરી',               mr: '🕒 हजेरी',               mwr: '🕒 हाजरी' },
  '⚡ Productivity':       { en: '⚡ Productivity',       hi: '⚡ प्रोडक्टिविटी',        hinglish: '⚡ Productivity',       gu: '⚡ પ્રોડક્ટિવિટી',        mr: '⚡ प्रोडक्टिव्हिटी',       mwr: '⚡ प्रोडक्टिविटी' },
  '📝 Daily Reports':      { en: '📝 Daily Reports',      hi: '📝 दैनिक रिपोर्ट',        hinglish: '📝 Daily Reports',      gu: '📝 દૈનિક રિપોર્ટ',        mr: '📝 दैनिक अहवाल',        mwr: '📝 दैनिक रिपोर्ट' },
  '🌴 My Leaves':          { en: '🌴 My Leaves',          hi: '🌴 मेरी छुट्टियां',       hinglish: '🌴 My Leaves',          gu: '🌴 મારી રજાઓ',           mr: '🌴 माझ्या रजा',          mwr: '🌴 म्हारी छुट्टियां' },
  '⏱  My Attendance':      { en: '⏱  My Attendance',      hi: '⏱  मेरी हाजिरी',          hinglish: '⏱  My Attendance',      gu: '⏱  મારી હાજરી',          mr: '⏱  माझी हजेरी',          mwr: '⏱  म्हारी हाजरी' },
  '💸 My Salary':          { en: '💸 My Salary',          hi: '💸 मेरी सैलरी',          hinglish: '💸 My Salary',          gu: '💸 મારો પગાર',           mr: '💸 माझा पगार',           mwr: '💸 म्हारी सैलरी' },
  '🗓 Work Calendar':      { en: '🗓 Work Calendar',      hi: '🗓 कार्य कैलेंडर',        hinglish: '🗓 Work Calendar',      gu: '🗓 કાર્ય કૅલેન્ડર',        mr: '🗓 कार्य कॅलेंडर',        mwr: '🗓 काम रो कैलेंडर' },
  '🔧 Machine Service QR': { en: '🔧 Machine Service QR', hi: '🔧 मशीन सर्विस QR', hinglish: '🔧 Machine Service QR', gu: '🔧 મશીન સર્વિસ QR', mr: '🔧 मशीन सर्व्हिस QR', mwr: '🔧 मशीन सर्विस QR' },
  '📞 Payment Follow-ups': { en: '📞 Payment Follow-ups', hi: '📞 पेमेंट फॉलो-अप', hinglish: '📞 Payment Follow-ups', gu: '📞 પેમેન્ટ ફોલો-અપ', mr: '📞 पेमेंट फॉलो-अप', mwr: '📞 पेमेंट रो फॉलो-अप' },
  '📍 Location & Privacy': { en: '📍 Location & Privacy', hi: '📍 लोकेशन और प्राइवेसी', hinglish: '📍 Location & Privacy', gu: '📍 લોકેશન અને પ્રાઇવસી', mr: '📍 लोकेशन आणि प्रायव्हसी', mwr: '📍 लोकेशन अर प्राइवेसी' },
  // Added after finding these had no entry at all, so useT returned the
  // raw label. Gujarati, Marathi and Marwari fall back to English until
  // somebody who speaks them can check a draft.
  '📌 Daily Tasks': { en: '📌 Daily Tasks', hi: '📌 रोज़ के काम', hinglish: '📌 Daily Tasks', gu: '📌 રોજનાં કામ', mr: '📌 रोजची कामे', mwr: '📌 रोज रा काम' },
  '🐞 Bug Reports': { en: '🐞 Bug Reports', hi: '🐞 गड़बड़ी रिपोर्ट', hinglish: '🐞 Bug Reports' },
  '💳 Subscriptions': { en: '💳 Subscriptions', hi: '💳 सब्सक्रिप्शन', hinglish: '💳 Subscriptions' },
  '📍 Team Map': { en: '📍 Team Map', hi: '📍 टीम मैप', hinglish: '📍 Team Map' },
  '🏪 Shop Visits': { en: '🏪 Shop Visits', hi: '🏪 दुकान विज़िट', hinglish: '🏪 Shop Visits' },
  '🛣 Route History': { en: '🛣 Route History', hi: '🛣 रूट हिस्ट्री', hinglish: '🛣 Route History' },
  '📊 Party Outstanding': { en: '📊 Party Outstanding', hi: '📊 पार्टी बकाया', hinglish: '📊 Party Outstanding' },
  '💲 Payment In': { en: '💲 Payment In', hi: '💲 आया पैसा', hinglish: '💲 Payment In' },
  '🚚 Delivery Challan': { en: '🚚 Delivery Challan', hi: '🚚 डिलीवरी चालान', hinglish: '🚚 Delivery Challan' },
  '💵 Non-GST Bills': { en: '💵 Non-GST Bills', hi: '💵 बिना GST बिल', hinglish: '💵 Non-GST Bills' },
  '💲 Payment Out': { en: '💲 Payment Out', hi: '💲 गया पैसा', hinglish: '💲 Payment Out' },
  '🔁 Recurring': { en: '🔁 Recurring', hi: '🔁 बार-बार वाले', hinglish: '🔁 Recurring' },
  '🏬 Branches': { en: '🏬 Branches', hi: '🏬 शाखाएँ', hinglish: '🏬 Branches' },
  '🔍 Search': { en: '🔍 Search', hi: '🔍 खोजें', hinglish: '🔍 Search' },
  '🔔 Send Notification': { en: '🔔 Send Notification', hi: '🔔 सूचना भेजें', hinglish: '🔔 Send Notification' },
  '🔔 Auto Reminders': { en: '🔔 Auto Reminders', hi: '🔔 ऑटो रिमाइंडर', hinglish: '🔔 Auto Reminders', gu: '🔔 ઓટો રિમાઇન્ડર', mr: '🔔 ऑटो रिमाइंडर', mwr: '🔔 ऑटो रिमाइंडर' },
  '🏢 Depts':              { en: '🏢 Depts',              hi: '🏢 विभाग',               hinglish: '🏢 Depts',              gu: '🏢 વિભાગો',              mr: '🏢 विभाग',               mwr: '🏢 विभाग' },
  '🗂  Manage Depts':      { en: '🗂  Manage Depts',      hi: '🗂  विभाग प्रबंधन',       hinglish: '🗂  Manage Depts',      gu: '🗂  વિભાગ સંચાલન',        mr: '🗂  विभाग व्यवस्थापन',     mwr: '🗂  विभाग प्रबंधन' },
  '🙂 Customer':           { en: '🙂 Customer',           hi: '🙂 ग्राहक',              hinglish: '🙂 Customer',           gu: '🙂 ગ્રાહક',              mr: '🙂 ग्राहक',              mwr: '🙂 ग्राहक' },
  '📲 WhatsApp Outbox':    { en: '📲 WhatsApp Outbox',    hi: '📲 व्हाट्सएप आउटबॉक्स',    hinglish: '📲 WhatsApp Outbox',    gu: '📲 વોટ્સએપ આઉટબોક્સ',     mr: '📲 व्हॉट्सअॅप आउटबॉक्स',    mwr: '📲 व्हाट्सएप आउटबॉक्स' },
  '⭐ Review':             { en: '⭐ Review',             hi: '⭐ रिव्यू',              hinglish: '⭐ Review',             gu: '⭐ રિવ્યૂ',              mr: '⭐ रिव्ह्यू',            mwr: '⭐ रिव्यू' },
  '📄 Job Detail':         { en: '📄 Job Detail',         hi: '📄 जॉब डिटेल',           hinglish: '📄 Job Detail',         gu: '📄 જોબ ડિટેલ',           mr: '📄 जॉब डिटेल',           mwr: '📄 जॉब डिटेल' },
  '🔐 Permissions':        { en: '🔐 Permissions',        hi: '🔐 अनुमतियां',           hinglish: '🔐 Permissions',        gu: '🔐 પરવાનગીઓ',            mr: '🔐 परवानग्या',           mwr: '🔐 अनुमतियां' },
  '🏭 Production Types':   { en: '🏭 Production Types',   hi: '🏭 प्रोडक्शन टाइप',       hinglish: '🏭 Production Types',   gu: '🏭 પ્રોડક્શન ટાઈપ',       mr: '🏭 प्रोडक्शन प्रकार',     mwr: '🏭 प्रोडक्शन टाइप' },
  '🌳 Hierarchy':          { en: '🌳 Hierarchy',          hi: '🌳 पदानुक्रम',           hinglish: '🌳 Hierarchy',          gu: '🌳 પદક્રમ',              mr: '🌳 पदानुक्रम',           mwr: '🌳 पदानुक्रम' },
  '📣 Broadcast':          { en: '📣 Broadcast',          hi: '📣 ब्रॉडकास्ट',          hinglish: '📣 Broadcast',          gu: '📣 બ્રોડકાસ્ટ',          mr: '📣 ब्रॉडकास्ट',          mwr: '📣 ब्रॉडकास्ट' },
  '👑 Super Admin':        { en: '👑 Super Admin',        hi: '👑 सुपर एडमिन',          hinglish: '👑 Super Admin',        gu: '👑 સુપર એડમિન',          mr: '👑 सुपर अॅडमिन',         mwr: '👑 सुपर एडमिन' },
  '⚙️  Company':           { en: '⚙️  Company',           hi: '⚙️  कंपनी',              hinglish: '⚙️  Company',           gu: '⚙️  કંપની',              mr: '⚙️  कंपनी',              mwr: '⚙️  कंपनी' },
  '💳 Billing & Plan':     { en: '💳 Billing & Plan',     hi: '💳 बिलिंग और प्लान',      hinglish: '💳 Billing & Plan',     gu: '💳 બિલિંગ અને પ્લાન',     mr: '💳 बिलिंग व प्लॅन',        mwr: '💳 बिलिंग अर प्लान' },
  '👤 My Profile':         { en: '👤 My Profile',         hi: '👤 मेरी प्रोफाइल',        hinglish: '👤 My Profile',         gu: '👤 મારી પ્રોફાઇલ',        mr: '👤 माझी प्रोफाइल',        mwr: '👤 म्हारी प्रोफाइल' },
  '👑 Platform Console':   { en: '👑 Platform Console',   hi: '👑 प्लेटफॉर्म कंसोल',     hinglish: '👑 Platform Console',   gu: '👑 પ્લેટફોર્મ કન્સોલ',    mr: '👑 प्लॅटफॉर्म कन्सोल',     mwr: '👑 प्लेटफॉर्म कंसोल' },

  // Super Admin section (Module 14)
  'Super Admin': { en: 'Super Admin', hi: 'सुपर एडमिन', hinglish: 'Super Admin', gu: 'સુપર એડમિન', mr: 'सुपर अॅडमिन', mwr: 'सुपर एडमिन' },
  'Platform': { en: 'Platform', hi: 'प्लेटफ़ॉर्म', hinglish: 'Platform', gu: 'પ્લેટફોર્મ', mr: 'प्लॅटफॉर्म', mwr: 'प्लेटफॉर्म' },
  '📢 Send Notification': { en: '📢 Send Notification', hi: '📢 नोटिफिकेशन भेजें', hinglish: '📢 Send Notification', gu: '📢 નોટિફિકેશન મોકલો', mr: '📢 नोटिफिकेशन पाठवा', mwr: '📢 नोटिफिकेशन भेजो' },
  '📜 Audit Log':      { en: '📜 Audit Log',      hi: '📜 ऑडिट लॉग',        hinglish: '📜 Audit Log',      gu: '📜 ઓડિટ લોગ',         mr: '📜 ऑडिट लॉग',        mwr: '📜 ऑडिट लॉग' },
  '🔑 API Keys':       { en: '🔑 API Keys',       hi: '🔑 API कीज़',         hinglish: '🔑 API Keys',       gu: '🔑 API કીઝ',          mr: '🔑 API कीज',         mwr: '🔑 API कीज़' },
  '🪝 Webhooks':       { en: '🪝 Webhooks',       hi: '🪝 वेबहुक्स',          hinglish: '🪝 Webhooks',       gu: '🪝 વેબહૂક્સ',          mr: '🪝 वेबहूक्स',         mwr: '🪝 वेबहुक्स' },
  '🌐 Custom Domain':  { en: '🌐 Custom Domain',  hi: '🌐 कस्टम डोमेन',       hinglish: '🌐 Custom Domain',  gu: '🌐 કસ્ટમ ડોમેન',       mr: '🌐 कस्टम डोमेन',      mwr: '🌐 कस्टम डोमेन' },
  '🎁 Referrals':      { en: '🎁 Referrals',      hi: '🎁 रेफरल',            hinglish: '🎁 Referrals',      gu: '🎁 રેફરલ',            mr: '🎁 रेफरल',           mwr: '🎁 रेफरल' },
};

/**
 * Sidebar — every entry corresponds to one legacy `<div class="page" id="page-*">`.
 * The route paths use the same suffix as the original IDs so a developer
 * porting code from the HTML can grep by ID and find the React route.
 */
const SECTIONS = [
  {
    title: 'Workspace',
    items: [
      { to: '/admin',         label: '🏠 Dashboard',          legacy: 'page-admin' },
      { to: '/job-cards',     label: '📋 Job Cards',          legacy: 'page-job-cards' },
      { to: '/completed',     label: '✅ Completed',          legacy: 'page-completed' },
      { to: '/hold',          label: '⏸ Hold Jobs',          legacy: 'page-hold' },
      { to: '/daily-tasks',   label: '📌 Daily Tasks',        legacy: 'page-daily-tasks' },
      { to: '/projects',      label: 'Brands & Projects',     legacy: 'page-projects' },
      { to: '/sop',           label: 'SOP / KRA / KPI',       legacy: 'page-sop' },
      // { to: '/bug-reports',   label: '🐞 Bug Reports',        legacy: 'page-bug-reports' },
      { to: '/subscriptions', label: '💳 Subscriptions',      legacy: 'page-subscriptions', roles: ['admin','superadmin','owner','accountant','manager'] },
      { to: '/chat',          label: '💬 Chat',               legacy: 'page-chat' },
      { to: '/communications', label: 'Communications',      legacy: 'page-communications' },
      { to: '/whatsapp-web',  label: '🟢 WhatsApp Web',       legacy: 'page-whatsapp-web' },
      { to: '/company-email', label: '📧 Company Email',     legacy: 'page-company-email' },
      { to: '/analytics',     label: '📊 Analytics',          legacy: 'page-analytics' },
    ],
  },
  {
    title: 'Designers & Production',
    items: [
      { to: '/designers',         label: '🎨 Designers',         legacy: 'page-designers' },
      { to: '/designer',          label: '🖌  My Designer Panel', legacy: 'page-designer' },
      { to: '/designers-view',    label: '👀 Designers View',    legacy: 'page-designers-view' },
      { to: '/jobsetter',         label: '🛠  Job Setter',        legacy: 'page-jobsetter' },
      { to: '/assign-prod',       label: '📥 Assign Production', legacy: 'page-assign-prod' },
      { to: '/production',        label: '🏭 Production',        legacy: 'page-production' },
      { to: '/prod-steps',        label: '📋 Prod Steps',        legacy: 'page-prod-steps' },
      { to: '/qc',                label: '🔍 QC',                legacy: 'page-qc' },
      { to: '/dispatch',          label: '🚚 Dispatch',          legacy: 'page-dispatch' },
      { to: '/machines',          label: '⚙️  Machines',          legacy: 'page-machines' },
      { to: '/machine-history',   label: '🕐 Machine History',   legacy: 'page-machine-history' },
      { to: '/machine-qr',        label: '🔧 Machine Service QR', legacy: 'page-machine-qr', roles: ['admin','superadmin','owner','manager','floor_manager'] },
    ],
  },
  {
    title: 'Sales & Leads',
    items: [
      { to: '/leads-crm',     label: '📞 Leads CRM',         legacy: 'page-leads-crm' },
      { to: '/tracking',      label: '📍 Team Map',          legacy: 'page-tracking' },
      { to: '/visits',        label: '🏪 Shop Visits',       legacy: 'page-visits' },
      { to: '/tracking/route', label: '🛣 Route History',    legacy: 'page-tracking-route' },
      { to: '/location-privacy', label: '📍 Location & Privacy', legacy: 'page-location-privacy' },
      { to: '/sales-panel',   label: '💼 Sales Panel',       legacy: 'page-sales-panel' },
      { to: '/sales-admin',   label: '👔 Sales Admin',       legacy: 'page-sales-admin' },
      { to: '/enquiry',       label: '❓ Enquiry',           legacy: 'page-enquiry' },
      { to: '/sample-dm',     label: '📦 Sample DM',         legacy: 'page-sample-dm' },
      { to: '/bulk-orders',   label: '📑 Bulk Orders',       legacy: 'page-bulk-orders' },
      { to: '/products',      label: '🛍  Products',         legacy: 'page-products' },
      { to: '/stock',         label: '📦 Stock',             legacy: 'page-stock' },
      { to: '/vendors',       label: '🏪 Vendors',           legacy: 'page-vendors' },
    ],
  },
  {
    title: 'Accounting',
    items: [
      { to: '/accounting',       label: '💰 Dashboard',        legacy: 'page-accounting' },

      // Parties first, and Party Outstanding with it. Who you deal with
      // and what they owe is the question this section gets asked most,
      // so it is not buried below ten document types.
      { to: '/accounting/parties', label: '🤝 Parties',        legacy: 'page-accounting-parties' },
      { to: '/accounting/payment-reminders', label: '📞 Payment Follow-ups', legacy: 'page-payment-reminders', roles: ['admin','superadmin','owner','manager','accountant','cashier'] },
      { to: '/accounting/reminder-campaign', label: '🔔 Auto Reminders', legacy: 'page-reminder-campaign', roles: ['admin','superadmin','owner','manager','accountant','cashier'] },
      { to: '/reports/party-outstanding', label: '📊 Party Outstanding', legacy: 'page-reports-party-outstanding' },

      // Then the sale, in the order it actually happens: quote, bill,
      // money in, and the documents that follow from it.
      { to: '/accounting/sales', label: '🧾 Sales Invoices',   legacy: 'page-accounting-sales' },
      { to: '/quotations',       label: '📄 Quotation / Estimate', legacy: 'page-quotations' },
      { to: '/payments/in',      label: '💲 Payment In',       legacy: 'page-payment-in' },
      { to: '/accounting/sales-returns', label: '↩️ Sales Return', legacy: 'page-accounting-sales-returns' },
      { to: '/accounting/credit-notes',  label: '📝 Credit Note',  legacy: 'page-accounting-credit-notes' },
      { to: '/accounting/challans',     label: '🚚 Delivery Challan', legacy: 'page-accounting-challans' },
      { to: '/accounting/proforma', label: '📄 Proforma Invoices', legacy: 'page-accounting-proforma' },

      // Sits next to Sales because it IS a sale — just one with no GST on it.
      // Not to be confused with 'Cash & Bank' further down, which is accounts.
      { to: '/accounting/cash-bills', label: '💵 Non-GST Bills', legacy: 'page-accounting-cash-bills' },

      // Everything else, in the order it was already in.
      { to: '/payments/out',     label: '💲 Payment Out',      legacy: 'page-payment-out' },
      { to: '/invoice-view',     label: '🧾 Invoice View',     legacy: 'page-invoice-view' },
      { to: '/accounting/items', label: '📦 Items',            legacy: 'page-accounting-items' },
      { to: '/expenses',         label: '🧾 Expenses',         legacy: 'page-expenses' },
      { to: '/purchase-orders',  label: '📦 Purchase Orders',  legacy: 'page-purchase-orders' },
      { to: '/accounting/purchases', label: '📦 Purchase Invoices',     legacy: 'page-accounting-purchases' },
      { to: '/accounting/purchase-returns', label: '↩️ Purchase Return', legacy: 'page-accounting-purchase-returns' },
      // The one Reports entry. Everything — the GST registers, the six ledger
      // reports that used to sit at /accounting/reports, and the rest — is
      // reached from this directory, so there is a single place to look and no
      // second list to keep in step with it.
      { to: '/reports',          label: '📊 Reports',          legacy: 'page-reports' },
      { to: '/accounting/gst',   label: '🧮 GST',              legacy: 'page-accounting-gst' },
      { to: '/accounting/debit-notes',  label: '📝 Debit Notes',  legacy: 'page-accounting-debit-notes' },
      { to: '/accounting/recurring',    label: '🔁 Recurring',     legacy: 'page-accounting-recurring' },
      { to: '/accounting/branches',     label: '🏬 Branches',      legacy: 'page-accounting-branches' },
      { to: '/accounting/search',       label: '🔍 Search',        legacy: 'page-accounting-search' },

      // Phase 2 — visible so users see the roadmap; the routes render stubs.
      { to: '/accounting/cash',      label: '💵 Cash & Bank',  legacy: 'page-accounting-cash' },
      { to: '/accounting/recon',     label: '🏦 Bank Recon',   legacy: 'page-accounting-recon' },
      { to: '/accounting/tds',       label: '🧾 TDS',          legacy: 'page-accounting-tds' },
      { to: '/accounting/inventory', label: '📦 Inventory',    legacy: 'page-accounting-inventory' },
      { to: '/accounting/daybook',   label: '📓 Day Book',     legacy: 'page-accounting-daybook' },
      { to: '/accounting/profit',    label: '📈 Profitability', legacy: 'page-accounting-profit' },
      { to: '/accounting/year-end',  label: '🗓️ Year-End Close', legacy: 'page-accounting-year-end' },
      { to: '/accounting/job-profit',label: '🏭 Job Profitability', legacy: 'page-accounting-job-profit' },
      { to: '/accounting/entries',   label: '📝 Journal',      legacy: 'page-accounting-entries' },
    ],
  },
  {
    title: 'HR',
    items: [
      { to: '/hr-dashboard',  label: '👥 HR Dashboard',      legacy: 'page-hr-dashboard', roles: ['admin','superadmin','owner','hr'] },
      { to: '/hr-staff',      label: '🧑‍💼 Staff',             legacy: 'page-hr-staff',     roles: ['admin','superadmin','owner','hr'] },
      { to: '/hr-leaves',     label: '🏖  Leaves',           legacy: 'page-hr-leaves',    roles: ['admin','superadmin','owner','hr'] },
      { to: '/hr-payroll',    label: '💵 Payroll',           legacy: 'page-hr-payroll',   roles: ['admin','superadmin','owner','hr'] },
      { to: '/hr-attendance', label: '🕒 Team Attendance',   legacy: 'page-hr-attendance', roles: ['admin','superadmin','owner','hr'] },
      { to: '/attendance',    label: '🕒 Attendance',        legacy: 'page-attendance' },
      { to: '/productivity',  label: '⚡ Productivity',      legacy: 'page-productivity', roles: ['admin','superadmin','owner','hr','manager'] },
      { to: '/kpi-scores',    label: 'KPI Scores',           legacy: 'page-kpi-scores' },
      { to: '/daily-reports', label: '📝 Daily Reports',      legacy: 'page-daily-reports' },
      { to: '/my-leaves',     label: '🌴 My Leaves',         legacy: 'page-my-leaves' },
      { to: '/my-attendance', label: '⏱  My Attendance',     legacy: 'page-my-attendance' },
      { to: '/my-salary',     label: '💸 My Salary',         legacy: 'page-my-salary' },
      { to: '/dept-mgmt',     label: '🏢 Depts',             legacy: 'page-dept-mgmt',    roles: ['admin','superadmin','owner','hr','manager'] },
      { to: '/work-calendar', label: '🗓 Work Calendar',     legacy: 'page-work-calendar', roles: ['admin','superadmin','owner','hr','manager'] },
      // '/manage-depts' is an alias of '/dept-mgmt' (see RESOURCE_ALIASES in
      // App.jsx) — it rendered the identical Departments page, so it's no longer
      // listed. The route still resolves for anyone holding an old link.
    ],
  },
  {
    title: 'Customer',
    items: [
      { to: '/cust-dashboard', label: '🙂 Customer',          legacy: 'page-cust-dashboard' },
      { to: '/customer-outbox', label: '📲 WhatsApp Outbox',   legacy: 'page-customer-outbox' },
      { to: '/official-whatsapp', label: '📲 Official WhatsApp', legacy: 'page-official-whatsapp' },
      { to: '/review',         label: '⭐ Review',            legacy: 'page-review' },
      { to: '/job-detail',     label: '📄 Job Detail',        legacy: 'page-job-detail' },
    ],
  },
  {
    title: 'Admin / Settings',
    items: [
      { to: '/send-notification', label: '🔔 Send Notification', legacy: 'page-send-notification', roles: ['admin','superadmin','owner'] },
      { to: '/permissions',      label: '🔐 Permissions',     legacy: 'page-permissions', roles: ['admin','superadmin','owner'] },
      { to: '/production-types', label: '🏭 Production Types', legacy: 'page-production-types', roles: ['admin','superadmin','owner'] },
      { to: '/hierarchy',        label: '🌳 Hierarchy',       legacy: 'page-hierarchy',   roles: ['admin','superadmin','owner'] },
      { to: '/broadcast',        label: '📣 Broadcast',       legacy: 'page-broadcast',   roles: ['admin','superadmin','owner'] },
      { to: '/superadmin',       label: '👑 Super Admin',     legacy: 'page-superadmin',  roles: ['superadmin'] },
      { to: '/company-settings', label: '⚙️  Company',         legacy: 'page-company-settings', roles: ['admin','superadmin','owner'] },
      { to: '/billing',          label: '💳 Billing & Plan',  legacy: 'page-billing',     roles: ['admin','superadmin','owner'] },
      { to: '/profile',          label: '👤 My Profile',      legacy: 'page-profile' },
      // No '/platform' entry here: it was gated `platform: true`, but a platform
      // admin is rendered PLATFORM_SECTIONS instead of SECTIONS, so this row
      // could never appear for anyone. Platform Console lives in PLATFORM_SECTIONS.
    ],
  },
  {
    title: 'Super Admin',
    items: [
      { to: '/audit-log',     label: '📜 Audit Log',     legacy: 'page-audit-log',     roles: ['admin','superadmin','owner'] },
      { to: '/api-keys',      label: '🔑 API Keys',      legacy: 'page-api-keys',      roles: ['admin','superadmin','owner'] },
      { to: '/webhooks',      label: '🪝 Webhooks',      legacy: 'page-webhooks',      roles: ['admin','superadmin','owner'] },
      { to: '/custom-domain', label: '🌐 Custom Domain', legacy: 'page-custom-domain', roles: ['admin','superadmin','owner'] },
      { to: '/referrals',     label: '🎁 Referrals',     legacy: 'page-referrals',     roles: ['admin','superadmin','owner'] },
    ],
  },
];

// Which job stage each nav row reports, so someone can see that eleven jobs are
// waiting in Designing without opening the page. 'active' is everything still in
// progress. A row not listed here carries no number: a badge people cannot act
// on is noise, and a wrong one is worse than none.
const STAGE_BADGE = {
  '/job-cards': 'active',
  '/designers': 'designer',
  '/designer': 'designer',
  '/designers-view': 'designer',
  '/jobsetter': 'jobsetter',
  '/production': 'production',
  '/qc': 'qc',
  '/dispatch': 'dispatch',
  '/hold': 'hold',
};

// Platform super-admins (MeraDhanda staff) operate the PLATFORM, not a CRM — so
// they get a focused nav (companies console + profile), never the tenant
// operational sections (Job Cards / Tasks / Designer / HR / …).
const PLATFORM_SECTIONS = [
  {
    title: 'Platform',
    items: [
      { to: '/platform', label: '👑 Platform Console', legacy: 'page-platform' },
      { to: '/platform-broadcast', label: '📢 Send Notification', legacy: 'page-platform-broadcast' },
      { to: '/profile',  label: '👤 My Profile',       legacy: 'page-profile' },
    ],
  },
];

// Which onboarding module each sidebar route belongs to. Routes not listed here
// are "core" and always shown. A module is hidden only if the tenant explicitly
// turned it off during onboarding (settings.modules[key] === false).
const MODULE_OF = {
  '/designers': 'designers', '/designer': 'designers', '/designers-view': 'designers', '/jobsetter': 'designers',
  '/machines': 'machines', '/machine-history': 'machines', '/machine-qr': 'machines',
  '/qc': 'qcDispatch', '/dispatch': 'qcDispatch',
  '/hr-dashboard': 'hr', '/hr-staff': 'hr', '/hr-leaves': 'hr', '/hr-payroll': 'hr',
  '/hr-attendance': 'hr', '/attendance': 'hr', '/productivity': 'hr', '/kpi-scores': 'hr', '/my-leaves': 'hr', '/my-attendance': 'hr',
  '/my-salary': 'hr', '/dept-mgmt': 'hr', '/manage-depts': 'hr',
  '/bulk-orders': 'bulk', '/enquiry': 'bulk', '/sample-dm': 'bulk',
};

// Strips the emoji/icon prefix most labels carry, so searching "job" matches
// "📋 Job Cards" — the raw label starts with a symbol, not the word itself.

function Sidebar({ open, onClose }) {
  const { profile, tenant, isPlatformAdmin, signOut } = useAuth();
  const t = useT(SECTION_S);
  const navigate = useNavigate();
  const location = useLocation();
  const [q, setQ] = useState('');
  const [expandedSections, setExpandedSections] = useState({});
  const role = profile?.role;
  const custom = profile?.customRole;
  const modules = tenant?.settings?.modules || null;
  const perms = profile?.permissions || {};
  const isAdmin = ['admin', 'superadmin', 'owner'].includes(role);

  const canSee = useCallback((item) => {
    if (item.platform) return isPlatformAdmin;
    if (['/company-email', '/sop', '/kpi-scores'].includes(item.to) && isSectionHidden(item.to, profile)) return false;
    // Hide a link only if its module was explicitly disabled in onboarding.
    const mod = MODULE_OF[item.to];
    if (mod && modules && modules[mod] === false) return false;
    if (isAdmin) return true; // admins/owners see everything
    // Per-user section visibility (allow-list). Permissions are ADDITIVE to role
    // access: an item gated by both a permission module AND a role list shows if
    // EITHER unlocks it, so granting (e.g.) Payroll reveals it to a non-HR staff
    // member while HR keeps its role-based access.
    const pmod = PERM_OF[item.to];
    const permGranted = pmod ? canViewModule(role, pmod, perms) : false;
    const roleOk = !item.roles || item.roles.includes(role) || item.roles.includes(custom);
    if (pmod && item.roles) return permGranted || roleOk;
    if (pmod) return permGranted;
    return roleOk;
  }, [isPlatformAdmin, modules, isAdmin, role, perms, custom, profile]);

  const onTrial = tenant && tenant.plan === 'trial';

  // Jobs per stage, counted server-side. Zero is not shown: an empty queue
  // needs no badge, and every row carrying a grey 0 buries the ones that matter.
  const stageCounts = useStageCounts();
  const badgeFor = useCallback((to) => {
    const key = STAGE_BADGE[to];
    if (!key) return 0;
    const n = key === 'active' ? stageCounts.active : (stageCounts.byStage[key] || 0);
    return Number(n) || 0;
  }, [stageCounts]);

  // Search matches against the TRANSLATED label (what's actually on screen),
  // so typing in Hindi/Gujarati/etc. finds the same items a user is reading.
  // Sections with no match collapse away instead of showing an empty title.
  const sections = isPlatformAdmin ? PLATFORM_SECTIONS : SECTIONS;

  useEffect(() => {
    const activeSection = sections.find(sec =>
      sec.items.some(item => location.pathname === item.to || location.pathname.startsWith(item.to + '/'))
    );
    if (activeSection) {
      setExpandedSections(prev => ({ ...prev, [activeSection.title]: true }));
    }
  }, [location.pathname, sections]);

  const query = q.trim().toLowerCase();
  const visibleSections = useMemo(() => {
    return sections
      .map((sec) => ({ ...sec, items: sec.items.filter(canSee) }))
      .map((sec) => ({
        ...sec,
        items: query ? sec.items.filter((item) => plainIconLabel(t(item.label)).toLowerCase().includes(query)) : sec.items,
      }))
      .filter((sec) => sec.items.length > 0);
  }, [sections, canSee, query, t]);

  const goToFirstMatch = (e) => {
    if (e.key !== 'Enter') return;
    const first = visibleSections[0]?.items[0];
    if (first) { navigate(first.to); onClose && onClose(); setQ(''); }
  };

  return (
    <>
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="sidebar-logo" style={{ display: 'block' }}>
          <div style={{ background: '#fff', borderRadius: 8, padding: '6px 10px', display: 'inline-block', marginBottom: 8 }}>
            <img src={tenant?.settings?.branding?.logo || '/logo.png'} alt="Logo" style={{ height: 24, display: 'block', maxWidth: 120, objectFit: 'contain' }} />
          </div>
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--sidebar-text-active)' }}>
            {tenant?.name || 'MeraDhanda CRM'}
          </div>
          {onTrial && (
            <a href="/billing" style={{ display: 'block', marginTop: 6, fontSize: 11, fontWeight: 500,
              color: tenant.expired ? '#FCA5A5' : '#FCD34D' }}>
              <IconLabel label={tenant.expired ? '⛔ Trial ended — upgrade' : `⏳ Trial · ${tenant.trialDaysLeft ?? 0} days left`} />
            </a>
          )}
        </div>
        <div style={{ padding: '0 12px 8px' }}>
          <div style={{ position: 'relative' }}>
            <Icon name="Search" size={15} className="sidebar-search-icon" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={goToFirstMatch}
              placeholder="Search menu…"
              style={{
                width: '100%', boxSizing: 'border-box',
                padding: '7px 28px 7px 30px',
                borderRadius: 8, border: '1px solid rgba(255,255,255,.14)',
                background: 'rgba(255,255,255,.08)', color: '#fff',
                fontSize: 13,
              }}
            />
            {q && (
              <button
                type="button"
                onClick={() => setQ('')}
                aria-label="Clear search"
                style={{
                  position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)',
                  background: 'none', border: 'none', color: 'rgba(255,255,255,.6)', cursor: 'pointer', fontSize: 13,
                }}
              >
                <Icon name="X" size={14} />
              </button>
            )}
          </div>
        </div>
        <nav>
          {visibleSections.map(sec => {
            const isExpanded = !!expandedSections[sec.title] || query.length > 0;
            return (
            <div key={sec.title}>
              <div 
                className="sidebar-section-title"
                onClick={() => setExpandedSections(prev => ({ ...prev, [sec.title]: !prev[sec.title] }))}
                style={{ cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
              >
                <span>{t(sec.title)}</span>
                <Icon name="ChevronDown" size={13} className={isExpanded ? 'sidebar-chevron is-expanded' : 'sidebar-chevron'} />
              </div>
              {isExpanded && sec.items.map(item => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={onClose}
                  onMouseEnter={() => prefetchRoute(item.to)}
                  data-legacy={item.legacy}
                  className={({ isActive }) => isActive ? 'active' : ''}
                  style={{ justifyContent: 'space-between' }}
                >
                  <IconLabel label={t(item.label)} route={item.to} />
                  {badgeFor(item.to) > 0 && (
                    <span
                      data-testid={`nav-count-${item.to}`}
                      title={`${badgeFor(item.to)} job${badgeFor(item.to) === 1 ? '' : 's'}`}
                      style={{
                        minWidth: 20, textAlign: 'center', padding: '1px 6px', borderRadius: 10,
                        fontSize: 11, fontWeight: 700, lineHeight: '16px',
                        background: 'rgba(255,255,255,.16)', color: '#fff', flexShrink: 0,
                      }}
                    >
                      {badgeFor(item.to) > 99 ? '99+' : badgeFor(item.to)}
                    </span>
                  )}
                </NavLink>
              ))}
            </div>
            );
          })}
          {query && visibleSections.length === 0 && (
            <div style={{ padding: '16px 16px', fontSize: 12, color: 'rgba(255,255,255,.55)' }}>
              No menu item matches "{q}"
            </div>
          )}
        </nav>
        <div style={{ marginTop: 'auto', padding: 16, borderTop: '1px solid rgba(255,255,255,.06)' }}>
          <div style={{ fontSize: 12, color: 'rgba(255,255,255,.55)', marginBottom: 8 }}>
            {profile?.name || profile?.email || 'Loading…'} <br/>
            <span style={{ fontSize: 10, opacity: .7 }}>{role || 'no role'} {custom ? `• ${custom}` : ''}</span>
          </div>
          <button className="btn btn-ghost btn-sm w-full" onClick={signOut} style={{ color: 'rgba(255,255,255,.85)' }}>
            <Icon name="LogOut" size={15} /> {t('Sign out')}
          </button>
        </div>
      </aside>
      <div className={`sidebar-overlay ${open ? 'open' : ''}`} onClick={onClose} />
    </>
  );
}

export default memo(Sidebar);
