"use client";
import React, { useState } from "react";
import {
  Nav, NavItem, NavLink, TabContent, TabPane, Form, Input, Label, Button, Row, Col, Card, CardBody,
} from "reactstrap";
import { toast } from "react-toastify";
import type { PlatformSettingsView } from "@velocity/db";
import { saveSettings } from "./actions";

const secretBadge = (set: boolean) =>
  set ? <span className="badge bg-success ms-1">kayıtlı</span> : <span className="badge bg-secondary ms-1">boş</span>;

export default function SettingsForm({ settings: s }: { settings: PlatformSettingsView }) {
  const [tab, setTab] = useState("site");
  const [saving, setSaving] = useState(false);

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);
    const fd = new FormData(e.currentTarget);
    try {
      await saveSettings(fd);
      toast.success("Ayarlar kaydedildi");
    } catch {
      toast.error("Kaydedilemedi");
    } finally {
      setSaving(false);
    }
  };

  const tabs = [
    { id: "site", label: "Site Ayarları" },
    { id: "google", label: "Google Ayarları" },
    { id: "mail", label: "Mail Ayarları" },
    { id: "ai", label: "Yapay Zeka Ayarları" },
    { id: "payment", label: "Ödeme Ayarları" },
  ];

  return (
    <Card>
      <CardBody>
        <Form onSubmit={onSubmit}>
          <Nav tabs className="mb-3">
            {tabs.map((t) => (
              <NavItem key={t.id}>
                <NavLink tag="button" type="button" className={tab === t.id ? "active" : ""} onClick={() => setTab(t.id)}>
                  {t.label}
                </NavLink>
              </NavItem>
            ))}
          </Nav>

          <TabContent activeTab={tab}>
            {/* Site */}
            <TabPane tabId="site">
              <Row className="g-3">
                <Col md={4}><Label className="form-label">Site Adı</Label><Input name="siteName" defaultValue={s.siteName} /></Col>
                <Col md={4}><Label className="form-label">Logo URL</Label><Input name="logoUrl" defaultValue={s.logoUrl ?? ""} /></Col>
                <Col md={4}><Label className="form-label">İletişim E-postası</Label><Input name="contactEmail" defaultValue={s.contactEmail ?? ""} /></Col>
                <Col md={12}>
                  <div className="form-check form-switch mb-2">
                    <Input className="form-check-input" type="checkbox" id="registrationOpen" name="registrationOpen" defaultChecked={s.registrationOpen} />
                    <Label className="form-check-label" htmlFor="registrationOpen">Self-serve kayıt açık</Label>
                  </div>
                  <div className="form-check form-switch">
                    <Input className="form-check-input" type="checkbox" id="requireEmailVerification" name="requireEmailVerification" defaultChecked={s.requireEmailVerification} />
                    <Label className="form-check-label" htmlFor="requireEmailVerification">E-posta doğrulaması zorunlu</Label>
                  </div>
                </Col>
                <Col md={4}><Label className="form-label">Dil</Label><Input name="defaultLocale" defaultValue={s.defaultLocale} /></Col>
                <Col md={4}><Label className="form-label">Para Birimi</Label><Input name="defaultCurrency" defaultValue={s.defaultCurrency} /></Col>
                <Col md={4}>
                  <Label className="form-label">Kur Kaynağı</Label>
                  <Input type="select" name="exchangeRateSource" defaultValue={s.exchangeRateSource}>
                    <option value="tcmb">TCMB</option>
                    <option value="manuel">Manuel</option>
                  </Input>
                </Col>
              </Row>
            </TabPane>

            {/* Google */}
            <TabPane tabId="google">
              <Row className="g-3">
                <Col md={6}><Label className="form-label">Google Analytics Ölçüm ID</Label><Input name="gaMeasurementId" placeholder="G-XXXXXXX" defaultValue={s.gaMeasurementId ?? ""} /></Col>
                <Col md={6}><Label className="form-label">reCAPTCHA Site Key</Label><Input name="recaptchaSiteKey" defaultValue={s.recaptchaSiteKey ?? ""} /></Col>
                <Col md={6}>
                  <Label className="form-label">reCAPTCHA Secret Key {secretBadge(s.recaptchaSecretSet)}</Label>
                  <Input name="recaptchaSecretKey" type="password" placeholder={s.recaptchaSecretSet ? "Değiştirmek için yeni anahtar girin" : ""} />
                </Col>
              </Row>
            </TabPane>

            {/* Mail */}
            <TabPane tabId="mail">
              <Row className="g-3">
                <Col md={4}><Label className="form-label">SMTP Host</Label><Input name="smtpHost" defaultValue={s.smtpHost ?? ""} /></Col>
                <Col md={2}><Label className="form-label">Port</Label><Input name="smtpPort" type="number" defaultValue={s.smtpPort ?? ""} /></Col>
                <Col md={3}><Label className="form-label">Kullanıcı</Label><Input name="smtpUser" defaultValue={s.smtpUser ?? ""} /></Col>
                <Col md={3}><Label className="form-label">Gönderen (From)</Label><Input name="smtpFrom" defaultValue={s.smtpFrom ?? ""} /></Col>
                <Col md={6}>
                  <Label className="form-label">SMTP Şifresi {secretBadge(s.smtpPassSet)}</Label>
                  <Input name="smtpPass" type="password" placeholder={s.smtpPassSet ? "Değiştirmek için yeni şifre girin" : ""} />
                </Col>
              </Row>
            </TabPane>

            {/* AI */}
            <TabPane tabId="ai">
              <Row className="g-3">
                <Col md={6}>
                  <Label className="form-label">Anthropic API Anahtarı {secretBadge(s.anthropicKeySet)}</Label>
                  <Input name="anthropicApiKey" type="password" placeholder={s.anthropicKeySet ? "Değiştirmek için yeni anahtar girin" : "sk-ant-..."} />
                </Col>
                <Col md={6}><Label className="form-label">Model</Label><Input name="anthropicModel" defaultValue={s.anthropicModel} /></Col>
              </Row>
            </TabPane>

            {/* Payment */}
            <TabPane tabId="payment">
              <Row className="g-3">
                <Col md={4}>
                  <Label className="form-label">Sağlayıcı</Label>
                  <Input type="select" name="paymentProvider" defaultValue={s.paymentProvider}>
                    <option value="none">Yok</option>
                    <option value="iyzico">iyzico</option>
                    <option value="stripe">Stripe</option>
                  </Input>
                </Col>
                <Col md={4}><Label className="form-label">Public Key</Label><Input name="paymentPublicKey" defaultValue={s.paymentPublicKey ?? ""} /></Col>
                <Col md={4}>
                  <Label className="form-label">Secret Key {secretBadge(s.paymentSecretSet)}</Label>
                  <Input name="paymentSecretKey" type="password" placeholder={s.paymentSecretSet ? "Değiştirmek için yeni anahtar girin" : ""} />
                </Col>
              </Row>
            </TabPane>
          </TabContent>

          <div className="text-end mt-4">
            <Button color="primary" type="submit" disabled={saving}>{saving ? "Kaydediliyor…" : "Kaydet"}</Button>
          </div>
        </Form>
      </CardBody>
    </Card>
  );
}
